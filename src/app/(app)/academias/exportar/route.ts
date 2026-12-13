import { requireRole } from "@/lib/auth";
import { rolesForModule } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { diaIso, fechaLarga } from "@/lib/fecha";
import { mapaNombresStaff } from "@/lib/staff";
import { excelInscritos } from "./excel";
import { temporadaAbierta } from "@/lib/preinscripciones";

export const dynamic = "force-dynamic";

/**
 * Descarga en Excel de los alumnos de cada profesor, con los datos de este momento.
 *
 * Lo bajan los que EDITAN academias (superadministrador y los dos coordinadores,
 * Laura 3-nov-2026): recepción consulta el módulo, pero un archivo con nombres y
 * edades de menores no sale de ahí. Las consultas corren con la sesión de quien
 * descarga, así que la RLS decide igual que en la matrícula.
 */
export async function GET() {
  await requireRole(rolesForModule("academias", "edit"));

  const supabase = await createClient();
  const { data: academias, error } = await supabase.from("academias").select("id, nombre, deporte");
  // ⚠️ Un error NO puede bajar un Excel vacío: se vería igual que un club sin
  // alumnos. Una lectura rechazada por RLS tampoco da error, solo 0 filas, y
  // las 4 academias siempre existen: si no llega ninguna, algo falló.
  if (error) return new Response(`No se pudo armar el Excel: ${error.message}`, { status: 500 });
  if (!academias?.length) return new Response("No se pudo armar el Excel: no se leyó ninguna academia.", { status: 500 });

  const [respuestas, nombres, temporada] = await Promise.all([
    Promise.all(academias.map((a) => supabase.rpc("academia_matricula", { p_academia: a.id }))),
    mapaNombresStaff(),
    temporadaAbierta(supabase),
  ]);
  const fallo = respuestas.find((r) => r.error)?.error;
  if (fallo) return new Response(`No se pudo armar el Excel: ${fallo.message}`, { status: 500 });
  // `mapaNombresStaff` no avisa si falla: sin esto saldrían todos "sin nombre".
  if (nombres.size === 0) return new Response("No se pudo armar el Excel: no se leyeron los entrenadores.", { status: 500 });

  // Preinscripciones de la temporada abierta (si hay). Son menos de 200 marcas;
  // se piden paginadas igual, para que el tope de 1.000 filas nunca recorte en silencio.
  const marcas = new Map<number, string>();
  if (temporada) {
    for (let desde = 0; ; desde += 1000) {
      const { data, error: errorMarcas } = await supabase
        .from("preinscripcion")
        .select("inscripcion_id, estado")
        .eq("temporada_id", temporada.id)
        .order("id")
        .range(desde, desde + 999);
      if (errorMarcas) return new Response(`No se pudo armar el Excel: ${errorMarcas.message}`, { status: 500 });
      for (const p of data ?? []) marcas.set(p.inscripcion_id, p.estado);
      if ((data ?? []).length < 1000) break;
    }
  }
  const preinscrito = (inscripcionId: number) => {
    const e = marcas.get(inscripcionId);
    return e === "preinscrito" ? "Sí" : e === "no_continua" ? "No continúa" : "No";
  };

  const matriculas = academias.flatMap((a, i) =>
    (respuestas[i].data ?? []).map((m) => ({
      miembro_id: m.miembro_id,
      nombre: m.nombre,
      edad: m.edad,
      academia: a.nombre,
      deporte: a.deporte,
      clases: m.clases,
      preinscrito: preinscrito(m.inscripcion_id),
    })),
  );

  const ahora = new Date().toISOString();
  const hoy = diaIso(ahora);
  const archivo = await excelInscritos({
    rotulo: `Corte del ${fechaLarga(ahora)} de ${hoy.slice(0, 4)}`,
    matriculas,
    nombres,
    temporada: temporada?.nombre ?? null,
  });

  return new Response(new Uint8Array(archivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="inscritos-por-entrenador-${hoy}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
