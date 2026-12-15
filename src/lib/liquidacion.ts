import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, ReglaConcepto, ReglaEscalon, ReglaMetodo } from "@/lib/database.types";
import { cuentaEnLiquidacion, solapa, vigenteEl } from "@/lib/reglas-vigencia";

const TIPO_LABEL: Record<string, string> = {
  por_clase: "Por clase",
  fijo_comision: "Fijo + comisión",
  fisico: "Físico",
};

export type LineaLiq = {
  claseId: number;
  fecha: string;
  hora: string | null;
  tipoLabel: string; // Particular / Paquete / Academia / Evento — o el nombre de la regla
  detalle: string; // cliente, academia o evento
  /** Cobrado al cliente. `null` en academia: esa plata sale de las facturas de Siigo,
   *  no de un precio interno, así que aquí no hay nada honesto que poner. */
  valorFacturado: number | null;
  valorProfesor: number; // a pagar al profesor
};

export type LiqProfesor = {
  id: string;
  nombre: string;
  compLabel: string; // tipo de compensación
  clases: number;
  facturado: number; // total cobrado a clientes (solo clases)
  variable: number; // pago por clases
  fijo: number; // salario fijo (modelo viejo)
  comision: number; // comisión quincenal (modelo viejo "físico")
  siigo: number; // pago por % de facturación Siigo (reglas alto rendimiento)
  eventos: number; // pago por eventos (torneos/clínicas/masterclass), aparte de clases
  total: number; // total a liquidar
  lineas: LineaLiq[];
};

/** El escalón aplicable: desde `min` asistentes se cobra `valor`; toma el mayor `min` ≤ n. */
function valorEscalon(escalones: ReglaEscalon[] | null, n: number): number {
  if (!escalones?.length) return 0;
  let valor = 0;
  for (const e of [...escalones].sort((a, b) => a.min - b.min)) {
    if (n >= e.min) valor = e.valor;
  }
  return valor;
}

/** Concepto (tipo de trabajo) de una clase, para casar con la regla del profesor. */
function conceptoDeClase(c: { tipo: string; paquete_cliente_id: number | null }): ReglaConcepto {
  if (c.tipo === "academia") return "academia";
  if (c.paquete_cliente_id) return "paquete";
  return "clase_particular";
}

type ReglaRow = {
  id: number;
  nombre: string;
  concepto: ReglaConcepto;
  metodo: ReglaMetodo;
  pct: number;
  valor: number;
  servicio_id: number | null;
  escalones: ReglaEscalon[] | null;
  dias: number[] | null;
  hora_desde: string | null;
  hora_hasta: string | null;
  umbral: number | null;
  activo: boolean;
  vigente_desde: string;
  vigente_hasta: string | null;
};

const METODOS_CLASE: ReglaMetodo[] = ["pct_facturado", "fijo_por_clase", "escalonado_asistentes", "por_alumno", "comision_umbral"];

/**
 * ¿La regla (de clase) aplica a esta clase? Casa por concepto (o comodín `clase`)
 * y, si tiene filtro, por día de la semana y por hora de inicio (rango [desde, hasta)).
 */
function reglaClaseAplica(
  r: ReglaRow,
  concepto: ReglaConcepto,
  weekday: number,
  horaInicio: string | null,
): boolean {
  if (!METODOS_CLASE.includes(r.metodo)) return false;
  if (r.concepto !== concepto && r.concepto !== "clase") return false;
  if (r.dias && r.dias.length > 0 && !r.dias.includes(weekday)) return false;
  if (r.hora_desde || r.hora_hasta) {
    if (!horaInicio) return false;
    const h = horaInicio.slice(0, 8);
    if (r.hora_desde && h < r.hora_desde.slice(0, 8)) return false;
    if (r.hora_hasta && h >= r.hora_hasta.slice(0, 8)) return false;
  }
  return true;
}

/** Pago de una clase según la regla (los métodos de Siigo se resuelven aparte). */
function pagoReglaClase(
  r: ReglaRow,
  ctx: { valorFacturado: number; alumnos: number; nPersonas: number; monthRank: number | null },
): number {
  switch (r.metodo) {
    case "pct_facturado":
      return Math.round((ctx.valorFacturado * Number(r.pct)) / 100);
    case "fijo_por_clase":
      return r.valor;
    case "por_alumno":
      return ctx.alumnos * r.valor;
    case "escalonado_asistentes":
      return valorEscalon(r.escalones, ctx.nPersonas);
    case "comision_umbral":
      // El fijo cubre las primeras `umbral` clases del mes; desde la (umbral+1) paga pct%.
      return ctx.monthRank != null && r.umbral != null && ctx.monthRank > r.umbral
        ? Math.round((ctx.valorFacturado * Number(r.pct)) / 100)
        : 0;
    default:
      return 0; // pct_siigo_servicio no depende de la clase
  }
}

/**
 * Liquidación por profesor en un periodo. Solo clases REALIZADAS.
 *
 * Convivencia de modelos:
 *   - Profesor CON reglas (`profesor_regla`) → se liquida por reglas (una por concepto):
 *     clase_particular / paquete / academia salen de las clases cerradas; el concepto
 *     `siigo` (alto rendimiento) = % de lo facturado en Siigo del servicio en el periodo.
 *   - Profesor SIN reglas → modelo viejo (`profesor_compensacion`), INTACTO:
 *     particular/paquete = % × facturado; academia = alumnos × tarifa; físico = asistentes × pago;
 *     + salario fijo / comisión quincenal prorrateados por `quincenas`.
 * Los eventos se pagan igual en ambos modelos (evento_profesores.pago).
 */
export async function calcularLiquidacion(
  desde: string,
  hasta: string,
  quincenas: number,
  // El Agente IA (24-nov-2026) calcula con la sesión que ya trae, y su banco de
  // preguntas corre por consola, donde no hay cookies. Sin este parámetro todo
  // sigue igual: la sesión de la petición.
  cliente?: SupabaseClient<Database>,
): Promise<LiqProfesor[]> {
  const supabase = cliente ?? (await createClient());

  const [{ data: profesores }, { data: comps }, { data: reglasRaw }, { data: clasesRaw }] = await Promise.all([
    // Se traen TODOS y se filtra abajo por "tiene con qué pagársele", no por rol.
    // Ver `esDocente`. (Esta lectura directa de `profiles` es una de las
    // excepciones legítimas a la regla 9: /liquidacion es solo del SA.)
    supabase.from("profiles").select("id, nombre, role, deportes").order("nombre"),
    supabase.from("profesor_compensacion").select("*"),
    supabase
      .from("profesor_regla")
      .select("id, profesor_id, nombre, concepto, metodo, pct, valor, servicio_id, escalones, dias, hora_desde, hora_hasta, umbral, activo, orden, vigente_desde, vigente_hasta")
      // Las del juego actual Y las versiones viejas: cada clase se paga con la regla
      // vigente EL DÍA de la clase (ver reglas-vigencia.ts). Sin esto, cambiar una
      // regla reescribía en pantalla los meses ya pagados.
      .or("activo.eq.true,vigente_hasta.not.is.null")
      .lte("vigente_desde", hasta)
      .order("orden")
      .order("id"),
    supabase
      .from("clases")
      .select("id, profesor_id, tipo, paquete_cliente_id, cliente_id, miembro_id, academia_id, fecha, hora_inicio, precio, valor_facturado, num_asistentes")
      .eq("estado", "realizada")
      .gte("fecha", desde)
      .lte("fecha", hasta),
  ]);

  const compById = new Map((comps ?? []).map((c) => [c.profesor_id, c]));
  // Quién se liquida por el MODELO DE REGLAS: el que tenga (o haya tenido) reglas. No
  // depende del periodo: si no, un mes sin reglas vigentes lo devolvería en silencio al
  // modelo viejo de `profesor_compensacion`.
  const conReglas = new Set<string>();
  // Las reglas que pagan en ALGÚN día de este periodo. Cada clase filtra después por su
  // fecha exacta (`vigenteEl`).
  const reglasByProf = new Map<string, ReglaRow[]>();
  for (const raw of reglasRaw ?? []) {
    const r = raw as ReglaRow;
    if (!cuentaEnLiquidacion(r)) continue;
    conReglas.add(raw.profesor_id);
    if (!solapa(r, desde, hasta)) continue;
    const arr = reglasByProf.get(raw.profesor_id) ?? [];
    arr.push(r);
    reglasByProf.set(raw.profesor_id, arr);
  }
  // Salario y % de Siigo se liquidan por PERIODO, no por clase: se toma la regla vigente el
  // primer día. Los cambios arrancan siempre un día 1 y el periodo nunca cruza de mes, así
  // que es la misma que la de cualquier otro día del periodo.
  const vigentesAlInicio = (rs: ReglaRow[]) => rs.filter((r) => vigenteEl(r, desde));
  const clases = clasesRaw ?? [];

  /**
   * Quién entra en la liquidación. El ROL dice qué ve la persona en la app; las
   * REGLAS dicen cómo se le paga — son dos preguntas distintas y antes se
   * resolvían con la misma respuesta (`role = 'profesor'`).
   *
   * Se rompía con Willington: es coordinador deportivo Y dicta las clases de las
   * 7 a.m., con salario fijo + comisión configurados. Al pasarlo a coordinador
   * desapareció de la liquidación y sus dos reglas quedaban sin calcularse nunca,
   * en silencio.
   *
   * La condición es aditiva a propósito: sigue entrando todo el que tenga rol
   * `profesor` aunque no tenga reglas, para que a quien le falte configurarlas le
   * salga $0 VISIBLE en vez de desaparecer del listado.
   *
   * Por lo mismo entra quien tenga deporte marcado o clases dictadas en el
   * periodo: Camilo pasó de profesor a coordinador sin reglas configuradas y sus
   * clases dejaron de verse aquí (15-dic-2026).
   */
  const conClases = new Set(clases.map((c) => c.profesor_id));
  const esDocente = (p: { id: string; role: string; deportes: string[] | null }) =>
    p.role === "profesor" ||
    (p.deportes ?? []).length > 0 ||
    conClases.has(p.id) ||
    reglasByProf.has(p.id) ||
    compById.has(p.id);
  const docentes = (profesores ?? []).filter(esDocente);

  // Ranking mensual de clases para reglas de tope (comision_umbral): cuenta TODAS las
  // clases realizadas del profesor desde el 1° del mes hasta `hasta` (acumulado del mes,
  // no por quincena), para saber cuál es la clase nº 1, 2, … N del mes.
  const rangoMes = new Map<number, number>(); // claseId → nº de clase del mes (1..N)
  const umbralProfIds = [...reglasByProf.entries()]
    .filter(([, rs]) => rs.some((r) => r.metodo === "comision_umbral"))
    .map(([pid]) => pid);
  if (umbralProfIds.length) {
    const mesDesde = `${desde.slice(0, 7)}-01`;
    const { data: mesClases } = await supabase
      .from("clases")
      .select("id, profesor_id, fecha, hora_inicio")
      .eq("estado", "realizada")
      .in("profesor_id", umbralProfIds)
      .gte("fecha", mesDesde)
      .lte("fecha", hasta)
      .order("fecha")
      .order("hora_inicio", { nullsFirst: true });
    const contador = new Map<string, number>();
    for (const mc of mesClases ?? []) {
      if (!mc.profesor_id) continue;
      const n = (contador.get(mc.profesor_id) ?? 0) + 1;
      contador.set(mc.profesor_id, n);
      rangoMes.set(mc.id, n);
    }
  }

  // Asistentes presentes por clase (academia / físico).
  const presentes = new Map<number, number>();
  const claseIds = clases.map((c) => c.id);
  if (claseIds.length) {
    const { data: asis } = await supabase.from("asistencias").select("clase_id, presente, estado").in("clase_id", claseIds);
    for (const a of asis ?? []) {
      const ok = a.estado ? a.estado === "presente" : a.presente;
      if (ok) presentes.set(a.clase_id, (presentes.get(a.clase_id) ?? 0) + 1);
    }
  }

  // Valor por clase de cada paquete = lo que ESE cliente pagó ÷ sus clases.
  // Desde el 30-sep-2026 el precio vive en la asignación (paquetes_cliente.precio),
  // no en el catálogo: el mismo paquete se cobra distinto según el cliente.
  const valorClasePq = new Map<number, number>();
  const pqIds = [...new Set(clases.map((c) => c.paquete_cliente_id).filter((x): x is number => x != null))];
  if (pqIds.length) {
    const { data: pcs } = await supabase.from("paquetes_cliente").select("id, num_clases, precio").in("id", pqIds);
    for (const p of pcs ?? []) {
      valorClasePq.set(p.id, p.num_clases > 0 ? Math.round((p.precio ?? 0) / p.num_clases) : 0);
    }
  }

  // Nombres de cliente + info de academia (nombre, precio, días) para detalle y valor facturado.
  const cliIds = [...new Set(clases.filter((c) => c.tipo === "individual").map((c) => c.cliente_id).filter((x): x is number => x != null))];
  const acaIds = [...new Set(clases.filter((c) => c.tipo === "academia").map((c) => c.academia_id).filter((x): x is number => x != null))];
  const cliName = new Map<number, string>();
  if (cliIds.length) {
    const { data } = await supabase.from("clientes").select("id, nombres, apellidos").in("id", cliIds);
    for (const c of data ?? []) cliName.set(c.id, `${c.apellidos}, ${c.nombres}`);
  }
  // Nombre del deportista (hermano) para el detalle; cae al nombre de la ficha.
  const miembroName = new Map<number, string>();
  const miembroIds = [...new Set(clases.filter((c) => c.tipo === "individual").map((c) => c.miembro_id).filter((x): x is number => x != null))];
  if (miembroIds.length) {
    const { data } = await supabase.from("cliente_miembros").select("id, nombres, apellidos").in("id", miembroIds);
    for (const m of data ?? []) miembroName.set(m.id, `${m.apellidos}, ${m.nombres}`);
  }
  const deportista = (c: { miembro_id: number | null; cliente_id: number | null }) =>
    (c.miembro_id != null ? miembroName.get(c.miembro_id) : null) ?? (c.cliente_id ? cliName.get(c.cliente_id) : null) ?? "—";
  // Solo el nombre: `precio` y `dias_semana` ya no se leen aquí. Se usaban para
  // estimar un "facturado" por clase que no existe — la academia se cobra por
  // mensualidad en Siigo.
  const acaInfo = new Map<number, { nombre: string; servicio_id: number | null }>();
  if (acaIds.length) {
    const { data } = await supabase.from("academias").select("id, nombre, servicio_id").in("id", acaIds);
    for (const a of data ?? []) acaInfo.set(a.id, { nombre: a.nombre, servicio_id: a.servicio_id });
  }

  const porProf = new Map<string, LiqProfesor>();
  for (const p of docentes) {
    const comp = compById.get(p.id);
    const tieneReglas = conReglas.has(p.id);
    porProf.set(p.id, {
      id: p.id,
      nombre: p.nombre ?? "—",
      compLabel: tieneReglas ? "Reglas personalizadas" : comp ? TIPO_LABEL[comp.tipo] ?? comp.tipo : "Sin configurar",
      clases: 0,
      facturado: 0,
      variable: 0,
      fijo: 0,
      comision: 0,
      siigo: 0,
      eventos: 0,
      total: 0,
      lineas: [],
    });
  }

  for (const c of clases) {
    if (!c.profesor_id) continue;
    const fila = porProf.get(c.profesor_id);
    if (!fila) continue;
    const comp = compById.get(c.profesor_id);
    // Solo las reglas vigentes el día de ESTA clase.
    const reglas = (reglasByProf.get(c.profesor_id) ?? []).filter((r) => vigenteEl(r, c.fecha));
    const alumnos = presentes.get(c.id) ?? 0;
    // Nº de personas de la clase particular (define el escalón). Cae a los presentes, o 1.
    const nPersonas = c.num_asistentes ?? Math.max(alumnos, 1);

    // Valor cobrado al cliente.
    let valorFacturado: number | null = 0;
    let tipoLabel: string;
    let detalle: string;
    if (c.tipo === "academia") {
      const aca = c.academia_id != null ? acaInfo.get(c.academia_id) : undefined;
      // La academia NO tiene facturado por clase. Antes se estimaba con
      // `precio ÷ (días×4) × alumnos`, un número inventado sentado al lado de la
      // plata real de Siigo. El ingreso de academia sale de las facturas del
      // servicio de Siigo al que apunta la academia, no de un precio interno.
      valorFacturado = null;
      tipoLabel = "Academia";
      detalle = `${aca?.nombre ?? "Academia"} · ${alumnos} alum.`;
    } else if (c.paquete_cliente_id) {
      valorFacturado = c.valor_facturado ?? valorClasePq.get(c.paquete_cliente_id) ?? 0;
      tipoLabel = "Paquete";
      detalle = deportista(c);
    } else {
      valorFacturado = c.valor_facturado ?? c.precio ?? 0;
      tipoLabel = "Particular";
      detalle = c.cliente_id || c.miembro_id ? deportista(c) : "Particular";
    }

    // Valor a pagar al profesor.
    let valorProfesor: number;
    if (conReglas.has(c.profesor_id)) {
      // Modelo nuevo: la primera regla (por orden) que aplique a esta clase, pero el
      // CONCEPTO EXACTO le gana al comodín `clase` sin importar el `orden`. Si no, una
      // comisión genérica ("50% de las clases de 7 a.m.") le tapa a la regla hecha para
      // academia solo por estar más arriba en la lista, y el profe cobra por la vía
      // equivocada sin que nadie se entere.
      const concepto = conceptoDeClase(c);
      const weekday = new Date(`${c.fecha}T00:00:00`).getDay();
      // Una regla de ACADEMIA con servicio solo paga las clases de esa academia
      // (24-sep-2026): Leo cobra $90.000 por clase de Recreativa Pádel y su clase
      // de Competencia se paga con el 50% de Siigo, no con los $90.000. La
      // academia de la clase la congela `clase_abrir_del_planeador` (null si la
      // clase mezcla academias o no tiene niños → solo casan reglas sin servicio).
      const servicioClase = c.academia_id != null ? acaInfo.get(c.academia_id)?.servicio_id ?? null : null;
      const aplica = (r: ReglaRow) =>
        reglaClaseAplica(r, concepto, weekday, c.hora_inicio) &&
        !(r.concepto === "academia" && r.servicio_id != null && r.servicio_id !== servicioClase);
      const regla =
        reglas.find((r) => r.concepto === concepto && aplica(r)) ??
        reglas.find((r) => r.concepto === "clase" && aplica(r));
      const monthRank = rangoMes.get(c.id) ?? null;
      // Sin facturado (academia) un método de % paga 0. Es lo correcto y además
      // VISIBLE: significa que a ese profe le falta su regla de academia, en vez
      // de pagarle un porcentaje sobre una cifra inventada sin que nadie lo note.
      valorProfesor = regla
        ? pagoReglaClase(regla, { valorFacturado: valorFacturado ?? 0, alumnos, nPersonas, monthRank })
        : 0;
      if (regla) {
        tipoLabel = regla.nombre; // etiqueta exacta ("Academia Recreativa Pádel", "Comisión 7 a.m."…)
        if (regla.metodo === "comision_umbral" && monthRank != null) {
          detalle = `${detalle} · clase #${monthRank} del mes`;
        }
      }
    } else if (comp?.tipo === "fisico") {
      valorProfesor = alumnos * comp.pago_asistencia;
    } else if (c.tipo === "academia") {
      valorProfesor = alumnos * (comp?.valor_alumno_academia ?? 0);
    } else {
      valorProfesor = Math.round(((valorFacturado ?? 0) * (comp ? Number(comp.pct_clase) : 0)) / 100);
    }

    fila.clases += 1;
    fila.facturado += valorFacturado ?? 0; // academia no suma: no tiene facturado propio
    fila.variable += valorProfesor;
    fila.lineas.push({ claseId: c.id, fecha: c.fecha, hora: c.hora_inicio, tipoLabel, detalle, valorFacturado, valorProfesor });
  }

  // ───────── Reglas de Siigo (alto rendimiento): % de lo facturado en el periodo ─────────
  const siigoReglas = [...reglasByProf].flatMap(([pid, rs]) =>
    vigentesAlInicio(rs).filter((r) => r.metodo === "pct_siigo_servicio").map((r) => ({ pid, r })),
  );
  if (siigoReglas.length) {
    const { data: ingreso } = await supabase.rpc("siigo_ingreso_servicio", { p_desde: desde, p_hasta: hasta });
    const montoServ = new Map<number, number>((ingreso ?? []).map((x) => [x.servicio_id, Number(x.monto)]));
    for (const { pid, r } of siigoReglas) {
      const fila = porProf.get(pid);
      if (!fila) continue;
      const base = r.servicio_id != null ? montoServ.get(r.servicio_id) ?? 0 : 0;
      const pago = Math.round((base * Number(r.pct)) / 100);
      fila.siigo += pago;
      fila.lineas.push({
        claseId: -r.id, // negativo: no choca con ids de clases
        fecha: hasta,
        hora: null,
        tipoLabel: r.nombre,
        detalle: `${Number(r.pct)}% de lo facturado en Siigo`,
        valorFacturado: base,
        valorProfesor: pago,
      });
    }
  }

  // ───────── Eventos del periodo (pago a profesores, aparte de las clases) ─────────
  const { data: eventosPeriodo } = await supabase
    .from("eventos")
    .select("id, nombre, fecha_inicio")
    .gte("fecha_inicio", desde)
    .lte("fecha_inicio", hasta);
  const evInfo = new Map((eventosPeriodo ?? []).map((e) => [e.id, e]));
  const evIds = (eventosPeriodo ?? []).map((e) => e.id);
  if (evIds.length) {
    const { data: evProfs } = await supabase
      .from("evento_profesores")
      .select("id, profesor_id, pago, evento_id")
      .in("evento_id", evIds);
    for (const ep of evProfs ?? []) {
      const fila = porProf.get(ep.profesor_id);
      if (!fila) continue;
      const ev = evInfo.get(ep.evento_id);
      fila.eventos += ep.pago ?? 0;
      fila.lineas.push({
        claseId: ep.id,
        fecha: ev?.fecha_inicio ?? desde,
        hora: null,
        tipoLabel: "Evento",
        detalle: ev?.nombre ?? "Evento",
        valorFacturado: 0,
        valorProfesor: ep.pago ?? 0,
      });
    }
  }

  for (const fila of porProf.values()) {
    if (conReglas.has(fila.id)) {
      const reglas = vigentesAlInicio(reglasByProf.get(fila.id) ?? []);
      // Salario fijo (regla): `valor` es MENSUAL → se prorratea por quincena (mes = 2 quincenas).
      const salMensual = reglas.filter((r) => r.metodo === "salario_fijo").reduce((s, r) => s + r.valor, 0);
      if (salMensual > 0) fila.fijo += Math.round((salMensual * quincenas) / 2);
    } else {
      // Modelo viejo (los profes con reglas no lo usan).
      const comp = compById.get(fila.id);
      if (comp?.tipo === "fijo_comision") fila.fijo = comp.salario_fijo * quincenas;
      if (comp?.tipo === "fisico") fila.comision = comp.comision_quincenal * quincenas;
    }
    fila.total = fila.variable + fila.fijo + fila.comision + fila.siigo + fila.eventos;
    fila.lineas.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora ?? "").localeCompare(b.hora ?? ""));
  }

  return [...porProf.values()];
}

