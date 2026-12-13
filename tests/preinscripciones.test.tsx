import React from "react";
import { describe, it, expect, vi, beforeAll } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient as sbClient } from "@supabase/supabase-js";
import { idDeHoja, revisionAtrasada } from "../src/lib/preinscripciones";

/**
 * Preinscripciones en academias (dic-2026).
 *
 * Tres frentes:
 *   · la regla de cruce, que vive en la base (`preinscripcion_procesar`), probada
 *     en SIMULACRO: calcula, revierte y devuelve el resumen, así que no deja
 *     respuestas ni marcas de mentira;
 *   · las pantallas, RENDERIZADAS de verdad (mismo arnés que academias-render);
 *   · la ruta que recibe la hoja: sin el secreto no entra nadie.
 *
 * No comprueban cifras del club (cambian a diario): comprueban que la regla no
 * adivine y que las pantallas se ejecuten enteras.
 */

vi.mock("@/lib/auth", () => ({
  requireRole: async () => PERFIL,
  requireProfile: async () => PERFIL,
  getProfile: async () => PERFIL,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => admin(),
  createAdminClient: async () => admin(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: any) => React.createElement("a", { href: String(href), ...r }, children),
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error("REDIRECT " + u); },
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const PERFIL = { id: "", role: "superadmin", nombre: "test", activo: true };
const admin = () =>
  sbClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

const P = <T,>(o: T) => Promise.resolve(o);
const render = async (fn: any, props: any) => renderToStaticMarkup(await fn(props));
const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const TITULOS = [
  "Marca temporal",
  "NOMBRE DEL PADRE, MADRE O ACUDIENTE",
  "NOMBRES Y APELLIDOS DEL DEPORTISTA 1",
  "NOMBRES Y APELLIDOS DEL DEPORTISTA 2",
  "ACADEMIA A LA QUE PERTENECE ACTUALMENTE",
  "¿EL DEPORTISTA DESEA CONTINUAR EN LA ACADEMIA DURANTE EL PROXIMO SEMESTRE 2027?",
];
const SI = "SI, DESEO CONTINUAR";

type Resumen = { nuevas: number; respuestas: number; aplicadas: number; por_revisar: number; descartadas: number };

/** Corre la hoja en simulacro: el resumen viaja en el mensaje de la excepción SIMULACRO. */
async function simular(valores: string[][]): Promise<Resumen> {
  const { error } = await admin().rpc("preinscripcion_procesar", { p_valores: valores, p_simulacro: true });
  expect(error?.message).toMatch(/^SIMULACRO /);
  return JSON.parse(error!.message.replace(/^SIMULACRO /, ""));
}

let temporadaId = 0;
let base: Resumen;
/** Un niño inscrito de verdad en tenis y su nombre, para probar que SÍ cruza. */
let inscrito: { nombres: string; apellidos: string } | null = null;

beforeAll(async () => {
  const db = admin();
  const { data: sa } = await db.from("profiles").select("id").eq("role", "superadmin").eq("activo", true).limit(1);
  if (!sa?.[0]) throw new Error("No hay superadministrador: esta prueba lo necesita.");
  PERFIL.id = sa[0].id;

  const { data: t } = await db.from("preinscripcion_temporada").select("id").is("cerrada_el", null).maybeSingle();
  if (!t) throw new Error("No hay temporada de preinscripciones abierta: estas pruebas la necesitan.");
  temporadaId = t.id;
  // Cómo está la temporada SIN agregar nada: lo que se compara es la diferencia.
  base = await simular([TITULOS]);

  const { data: i } = await db
    .from("inscripciones")
    .select("id, academias!inner(deporte), cliente_miembros!inner(nombres, apellidos)")
    .eq("activa", true)
    .eq("academias.deporte", "tenis")
    .limit(200);
  // Uno cuyo nombre completo no lo comparta nadie más en tenis (si no, sería «varios» con razón).
  const nombres = (i ?? []).map((x) => x.cliente_miembros as unknown as { nombres: string; apellidos: string });
  const llave = (n: { nombres: string; apellidos: string }) => `${n.nombres} ${n.apellidos}`.toLowerCase().trim();
  inscrito = nombres.find((n) => n.nombres.trim().includes(" ") === false && nombres.filter((m) => llave(m) === llave(n)).length === 1) ?? null;
});

describe("la regla de cruce (en la base, en simulacro)", () => {
  it("una hoja sin respuestas nuevas no cambia nada", () => {
    expect(base.nuevas).toBe(0);
    expect(base.respuestas).toBe(base.aplicadas + base.por_revisar + base.descartadas);
  });

  it("un nombre que no es de nadie NO se marca: va a la bandeja", async () => {
    const r = await simular([TITULOS, ["1/01/2027 8:00:00", "Acudiente De Prueba", "Zzqx Inexistente Wkwk", "", "TENIS", SI]]);
    expect(r.nuevas).toBe(1);
    expect(r.por_revisar).toBe(base.por_revisar + 1);
    expect(r.aplicadas).toBe(base.aplicadas);
  });

  it("un nombre de una sola palabra tampoco se adivina", async () => {
    const r = await simular([TITULOS, ["1/01/2027 8:00:00", "Acudiente", "Emma", "", "TENIS", SI]]);
    expect(r.por_revisar).toBe(base.por_revisar + 1);
  });

  it("cada deportista de la misma respuesta cuenta aparte, y las celdas vacías no", async () => {
    const r = await simular([
      TITULOS,
      ["1/01/2027 8:00:00", "Acudiente", "Zzqx Uno Wkwk", "Zzqx Dos Wkwk", "PADEL", SI],
      ["1/01/2027 9:00:00", "Acudiente", "Zzqx Tres Wkwk", "", "PADEL", SI],
    ]);
    expect(r.nuevas).toBe(3);
  });

  it("la misma respuesta enviada dos veces entra una sola vez", async () => {
    const fila = ["1/01/2027 8:00:00", "Acudiente", "Zzqx Repetido Wkwk", "", "TENIS", SI];
    const r = await simular([TITULOS, fila, fila]);
    expect(r.nuevas).toBe(1);
  });

  it("un deporte que no es tenis ni pádel va a la bandeja, no se inventa", async () => {
    const r = await simular([TITULOS, ["1/01/2027 8:00:00", "Acudiente", "Zzqx Golfista Wkwk", "", "GOLF", SI]]);
    expect(r.por_revisar).toBe(base.por_revisar + 1);
  });

  it("un niño inscrito cruza solo aunque lo escriban en mayúsculas y sin tildes", async () => {
    if (!inscrito) return; // sin un nombre único no hay cómo afirmarlo sin depender del club
    const escrito = `${inscrito.nombres} ${inscrito.apellidos}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
    // Solo se afirma si el nombre tiene al menos dos palabras (la regla lo exige).
    if (escrito.trim().split(/\s+/).length < 2) return;
    const r = await simular([TITULOS, ["1/01/2027 8:00:00", "Acudiente", escrito, "", "TENIS", SI]]);
    expect(r.nuevas).toBe(1);
    expect(r.aplicadas).toBe(base.aplicadas + 1);
    expect(r.por_revisar).toBe(base.por_revisar);
  });

  it("si el formulario pierde una columna, falla diciéndolo en vez de leer otra", async () => {
    const { error } = await admin().rpc("preinscripcion_procesar", {
      p_valores: [["Marca temporal", "NOMBRE DEL ACUDIENTE", "OTRA COSA"], ["1/01/2027", "x", "y"]],
      p_simulacro: true,
    });
    expect(error?.message).toContain("no trae las columnas esperadas");
  });

  it("nadie con sesión puede llamar la carga de la hoja ni escribir las marcas a mano", async () => {
    const anon = sbClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false },
    });
    const { error } = await anon.rpc("preinscripcion_procesar", { p_valores: [TITULOS] });
    expect(error).not.toBeNull();
    const { data } = await anon.from("preinscripcion").select("id").limit(1);
    expect(data ?? []).toHaveLength(0);
    const { error: errorMarca } = await anon.rpc("preinscripcion_marcar", { p_inscripcion: 1, p_estado: "preinscrito" });
    expect(errorMarca).not.toBeNull();
  });
});

describe("las pantallas de preinscripciones se renderizan enteras", () => {
  it("la pantalla de preinscripciones: avance por academia y la bandeja", async () => {
    const { default: Page } = await import("../src/app/(app)/academias/preinscripciones/page");
    const t = texto(await render(Page, {}));
    expect(t).toContain("Preinscripciones");
    expect(t).toContain("Por academia");
    expect(t).toContain("Por revisar");
    expect(t).toMatch(/\d+ de \d+/);
    // El superadministrador ve cómo abrir la temporada siguiente.
    expect(t).toContain("Abrir una temporada nueva");
  });

  it("solo el superadministrador ve «Abrir una temporada nueva»; recepción no puede resolver la bandeja", async () => {
    const { default: Page } = await import("../src/app/(app)/academias/preinscripciones/page");
    const rolReal = PERFIL.role;
    try {
      PERFIL.role = "coord_deportivo";
      expect(texto(await render(Page, {}))).not.toContain("Abrir una temporada nueva");
      PERFIL.role = "recepcion";
      const t = texto(await render(Page, {}));
      expect(t).not.toContain("Abrir una temporada nueva");
      expect(t).not.toContain("No está en las academias");
    } finally {
      PERFIL.role = rolReal;
    }
  });

  it("la matrícula trae la columna «Preinscripción», el filtro y el avance", async () => {
    const { data: a } = await admin().from("inscripciones").select("academia_id").eq("activa", true).limit(1);
    if (!a?.[0]) throw new Error("No hay inscripciones activas: esta prueba necesita datos.");
    const { default: Page } = await import("../src/app/(app)/academias/[id]/page");
    const html = await render(Page, { params: P({ id: String(a[0].academia_id) }) });
    const t = texto(html);
    expect(html).toContain('aria-label="Avance de preinscripciones"');
    expect(t).toContain("Preinscripción");
    expect(t).toContain("Sin preinscribir");
    expect(html).toContain('aria-label="Filtrar por preinscripción"');
    // Quien edita la ve como botón de un clic.
    expect(html).toMatch(/<button[^>]*aria-pressed/);
  });

  it("recepción ve la etiqueta pero no el botón para cambiarla", async () => {
    const { data: a } = await admin().from("inscripciones").select("academia_id").eq("activa", true).limit(1);
    const { default: Page } = await import("../src/app/(app)/academias/[id]/page");
    const rolReal = PERFIL.role;
    try {
      PERFIL.role = "recepcion";
      const html = await render(Page, { params: P({ id: String(a![0].academia_id) }) });
      expect(texto(html)).toContain("Preinscripción");
      expect(html).not.toMatch(/Clic para (marcarlo preinscrito|quitar la marca)/);
    } finally {
      PERFIL.role = rolReal;
    }
  });

  it("la lista de una clase muestra la etiqueta de cada niño", async () => {
    const { data: x } = await admin().from("inscripcion_clase").select("clase_id").limit(1);
    if (!x?.[0]) throw new Error("Ningún niño tiene clase: esta prueba necesita datos.");
    const { default: Page } = await import("../src/app/(app)/academias/clase/[id]/page");
    const t = texto(await render(Page, { params: P({ id: String(x[0].clase_id) }) }));
    expect(t).toMatch(/Preinscrito|Sin preinscribir|No continúa/);
  });

  it("la portada de academias muestra el avance del deporte", async () => {
    const { default: Page } = await import("../src/app/(app)/academias/page");
    const html = await render(Page, { searchParams: P({}) });
    expect(html).toContain('aria-label="Avance de preinscripciones"');
    expect(html).toContain('href="/academias/preinscripciones"');
    expect(texto(html)).toContain("Preinscripciones de tenis");
  });
});

describe("quién puede marcar", () => {
  it("las acciones de marcar y de resolver la bandeja exigen EDITAR academias (recepción no)", async () => {
    const { marcarPreinscripcion, resolverPreinscripcion, abrirTemporadaPreinscripcion } = await import(
      "../src/app/(app)/academias/actions"
    );
    const auth = await import("@/lib/auth");
    const con = (rol: string) =>
      vi.spyOn(auth, "requireRole").mockImplementation(async (roles: string[]) => {
        if (!roles.includes(rol)) throw new Error("REDIRECT sin permiso");
        return PERFIL as never;
      });

    let spy = con("recepcion");
    try {
      await expect(marcarPreinscripcion(1, "preinscrito")).rejects.toThrow("sin permiso");
      await expect(resolverPreinscripcion(1, null)).rejects.toThrow("sin permiso");
    } finally {
      spy.mockRestore();
    }
    // Abrir temporada: ni siquiera coordinación.
    spy = con("coord_admin");
    try {
      await expect(abrirTemporadaPreinscripcion({}, new FormData())).rejects.toThrow("sin permiso");
    } finally {
      spy.mockRestore();
    }
  });

  it("la función de la base rechaza a quien no tiene rol, aunque la llame directo", async () => {
    // service_role no tiene `auth.uid()` ni rol de la app: tiene que rebotar igual.
    const { error } = await admin().rpc("preinscripcion_marcar", { p_inscripcion: 1, p_estado: "preinscrito" });
    expect(error?.message).toContain("No tienes permiso");
    const { error: e2 } = await admin().rpc("preinscripcion_temporada_abrir", { p_nombre: "x", p_hoja: "" });
    expect(e2?.message).toContain("Solo el superadministrador");
    // Y la temporada sigue siendo la misma.
    const { data } = await admin().from("preinscripcion_temporada").select("id").is("cerrada_el", null).maybeSingle();
    expect(data?.id).toBe(temporadaId);
  });
});

describe("la ruta que recibe la hoja", () => {
  const llamar = async (cuerpo: unknown, secreto?: string) => {
    const { POST } = await import("../src/app/api/preinscripciones/hoja/route");
    return POST(
      new Request("http://localhost/api/preinscripciones/hoja", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(secreto ? { "x-sync-secret": secreto } : {}) },
        body: JSON.stringify(cuerpo),
      }),
    );
  };

  it("sin el secreto, o con uno equivocado, no entra", async () => {
    process.env.PREINSCRIPCIONES_SECRET = "secreto-de-prueba";
    expect((await llamar({ hojaId: "x", valores: [TITULOS] })).status).toBe(401);
    expect((await llamar({ hojaId: "x", valores: [TITULOS] }, "otro")).status).toBe(401);
  });

  it("si el secreto no está configurado en el servidor, no acepta nada", async () => {
    delete process.env.PREINSCRIPCIONES_SECRET;
    expect((await llamar({ hojaId: "x", valores: [TITULOS] }, "")).status).toBe(503);
  });

  it("rechaza un cuerpo que no es una hoja y una hoja que no es la de la temporada abierta", async () => {
    process.env.PREINSCRIPCIONES_SECRET = "secreto-de-prueba";
    expect((await llamar({ hojaId: "x", valores: "no soy una hoja" }, "secreto-de-prueba")).status).toBe(400);
    expect((await llamar({ hojaId: "x", valores: [[1, 2]] }, "secreto-de-prueba")).status).toBe(400);
    expect((await llamar({ hojaId: "hoja-de-otra-temporada", valores: [TITULOS] }, "secreto-de-prueba")).status).toBe(409);
  });
});

describe("utilidades", () => {
  it("saca el id de la hoja de un enlace de Google o del id pelado", () => {
    const id = "1PSeYAOYtVcu_adCQ4JqBoG_BIZDXhOpucM01SYJyY6Q";
    expect(idDeHoja(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=173963215#gid=173963215`)).toBe(id);
    expect(idDeHoja(`  ${id} `)).toBe(id);
    expect(idDeHoja("https://forms.gle/abc")).toBeNull();
    expect(idDeHoja("hola")).toBeNull();
  });

  it("avisa cuando el formulario lleva más de 8 horas sin revisarse", () => {
    const ahora = Date.parse("2026-12-13T20:00:00Z");
    expect(revisionAtrasada(null, ahora)).toBe(true);
    expect(revisionAtrasada("2026-12-13T15:00:00Z", ahora)).toBe(false);
    expect(revisionAtrasada("2026-12-13T11:00:00Z", ahora)).toBe(true);
  });
});
