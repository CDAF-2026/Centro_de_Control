import { createHash, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/database.types";

export const dynamic = "force-dynamic";

/**
 * Por aquí LLEGA la hoja de respuestas del formulario de preinscripción.
 *
 * La hoja es del club y tiene datos de menores, así que no se publica ni se
 * comparte con una cuenta del sistema: un script de Google que corre con la
 * cuenta de Laura (que ya tiene acceso de lectura) la lee cada 4 horas y la
 * envía aquí completa. El script está en `scripts/preinscripciones-apps-script.gs`.
 *
 * Esta ruta no decide nada: comprueba el secreto, comprueba que la hoja sea la
 * de la temporada abierta y le entrega las filas a `preinscripcion_procesar`,
 * que es donde vive la regla de cruce (la misma que usa la carga por consola).
 *
 * Sin sesión a propósito (la llama Google, no una persona): por eso está en
 * `PUBLIC_PATHS` del middleware y por eso exige el secreto en cada llamada.
 */

const TOPE_FILAS = 5000;
const TOPE_COLUMNAS = 40;

function igual(a: string, b: string) {
  // Se comparan las huellas: `timingSafeEqual` exige el mismo largo.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export async function POST(request: Request) {
  const secreto = process.env.PREINSCRIPCIONES_SECRET;
  if (!secreto) return Response.json({ ok: false, error: "Sin configurar" }, { status: 503 });
  if (!igual(request.headers.get("x-sync-secret") ?? "", secreto)) {
    return Response.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }

  const cuerpo = (await request.json().catch(() => null)) as { hojaId?: unknown; valores?: unknown } | null;
  const valores = cuerpo?.valores;
  const hojaId = typeof cuerpo?.hojaId === "string" ? cuerpo.hojaId : "";
  const bienFormada =
    Array.isArray(valores) &&
    valores.length >= 1 &&
    valores.length <= TOPE_FILAS &&
    valores.every(
      (f) => Array.isArray(f) && f.length <= TOPE_COLUMNAS && f.every((c) => typeof c === "string" && c.length <= 500),
    );
  if (!bienFormada) return Response.json({ ok: false, error: "Hoja inválida" }, { status: 400 });

  const admin = createAdminClient();
  const { data: temporada, error: errorTemporada } = await admin
    .from("preinscripcion_temporada")
    .select("id, hoja_id")
    .is("cerrada_el", null)
    .maybeSingle();
  if (errorTemporada) return Response.json({ ok: false, error: "No se pudo leer la temporada" }, { status: 503 });
  if (!temporada) return Response.json({ ok: false, error: "No hay temporada abierta" }, { status: 409 });
  // El script de la temporada pasada no puede seguir marcando en la nueva.
  if (!temporada.hoja_id || temporada.hoja_id !== hojaId) {
    return Response.json({ ok: false, error: "Esa hoja no es la de la temporada abierta" }, { status: 409 });
  }

  const { data, error } = await admin.rpc("preinscripcion_procesar", { p_valores: valores as Json });
  if (error) {
    // Que la pantalla lo diga: "no hay respuestas nuevas" y "no se pudo leer" no pueden verse igual.
    console.error("[preinscripciones] no se pudo procesar la hoja:", error.message);
    await admin.rpc("preinscripcion_fallo", { p_error: error.message });
    return Response.json({ ok: false, error: error.message }, { status: 422 });
  }
  return Response.json({ ok: true, resumen: data });
}
