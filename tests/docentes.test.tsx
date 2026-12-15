import React from "react";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient as sbClient } from "@supabase/supabase-js";
import pg from "pg";

/**
 * Quien dicta clases no puede desaparecer por un cambio de rol.
 *
 * Camilo (15-dic-2026): pasó de profesor a coordinador deportivo sin reglas de
 * pago y, sin ningún error, quedó como "—" en /academias, salió de los selectores
 * de entrenador y de la liquidación. Ninguna prueba escribe datos: la que cambia
 * un perfil lo hace dentro de una transacción que se revierte.
 */

const admin = () =>
  sbClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

// Con service_role `staff_directorio` sale vacío (exige `auth.uid()`): se lee de
// `profiles`. Y `staff_docentes` queda vacío A PROPÓSITO: es el peor caso, nadie
// reconocido como docente, y aun así la lista tiene que decir los nombres.
const conDirectorio = () => {
  const c = admin();
  const rpc = c.rpc.bind(c) as any;
  (c as any).rpc = (fn: string, args: any) =>
    fn === "staff_directorio"
      ? c.from("profiles").select("id, nombre, role, activo")
      : fn === "staff_docentes"
        ? Promise.resolve({ data: [], error: null })
        : rpc(fn, args);
  return c;
};

const PERFIL = { id: "", role: "superadmin", nombre: "test", activo: true };
vi.mock("@/lib/auth", () => ({
  requireRole: async () => PERFIL,
  requireProfile: async () => PERFIL,
  getProfile: async () => PERFIL,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => conDirectorio() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: any) => React.createElement("a", { href: String(href), ...r }, children),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

describe("staff_docentes", () => {
  const client = new pg.Client({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT) || 5432,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE,
    ssl: { rejectUnauthorized: false },
  });
  beforeAll(() => client.connect());
  afterAll(() => client.end());

  it("conserva a quien tiene clases aunque pierda el rol, las reglas y el deporte", async () => {
    await client.query("begin");
    try {
      const { rows } = await client.query(
        `select p.id from public.profiles p
          where p.activo and p.role = 'profesor'
            and exists (select 1 from public.clase_semanal c where c.profesor_id = p.id and c.activa)
          limit 1`,
      );
      const id = rows[0].id;
      await client.query("update public.profiles set role = 'coord_deportivo', deportes = '{}' where id = $1", [id]);
      await client.query("update public.profesor_regla set activo = false where profesor_id = $1", [id]);
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: id, role: "authenticated" }),
      ]);
      await client.query("set local role authenticated");
      const r = await client.query("select id from public.staff_docentes(true)");
      expect(r.rows.map((x) => x.id)).toContain(id);
    } finally {
      await client.query("rollback");
    }
  });
});

describe("pantallas", () => {
  it("/academias nombra a todo el que tiene clases, aunque no salga como docente", async () => {
    const { data: cs } = await admin().rpc("planeador_semana", { p_deporte: "tenis" });
    const ids = [...new Set((cs ?? []).map((c: any) => c.profesor_id))] as string[];
    const { data: ps } = await admin().from("profiles").select("nombre").in("id", ids);
    const { default: Pagina } = await import("../src/app/(app)/academias/page");
    const html = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) }));
    expect(ps!.length).toBeGreaterThan(0);
    for (const p of ps!) expect(html).toContain(p.nombre);
  });

  it("la liquidación incluye a todo el que dictó clases en el periodo", async () => {
    const [desde, hasta] = ["2026-12-01", "2026-12-15"];
    const { data: cs } = await admin()
      .from("clases")
      .select("profesor_id")
      .eq("estado", "realizada")
      .not("profesor_id", "is", null)
      .gte("fecha", desde)
      .lte("fecha", hasta);
    const { calcularLiquidacion } = await import("../src/lib/liquidacion");
    const salen = new Set((await calcularLiquidacion(desde, hasta, 1, admin() as any)).map((p) => p.id));
    for (const id of new Set(cs!.map((c) => c.profesor_id))) expect(salen).toContain(id);
  });
});
