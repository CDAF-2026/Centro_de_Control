import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Preinscripciones en academias (dic-2026): qué niños de la matrícula ya dijeron
 * que siguen el semestre que viene. Las marcas se alimentan de la hoja de
 * respuestas del formulario de Google del club y también se ponen a mano.
 *
 * La regla de cruce NO vive aquí: vive en la base (`preinscripcion_procesar`),
 * en una sola copia. Este archivo solo lee.
 */

/** `sin` = sin preinscribir (no hay marca, o alguien la quitó a mano). */
export type EstadoPreinscripcion = "preinscrito" | "no_continua" | "sin";

export const ESTADO_PREINSCRIPCION: Record<EstadoPreinscripcion, string> = {
  preinscrito: "Preinscrito",
  no_continua: "No continúa",
  sin: "Sin preinscribir",
};

/**
 * Quién abre la temporada siguiente: SOLO el superadministrador. Regla de dentro
 * del módulo (mismo patrón que `PUEDE_PAUSAR_ACADEMIAS`): de esta lista beben la
 * acción y el botón, y la función `preinscripcion_temporada_abrir` dice lo mismo
 * en la base.
 */
export const PUEDE_ABRIR_TEMPORADA = ["superadmin"] as const;

export function puedeAbrirTemporada(role: string) {
  return (PUEDE_ABRIR_TEMPORADA as readonly string[]).includes(role);
}

export type TemporadaPreinscripcion = {
  id: number;
  nombre: string;
  hoja_id: string | null;
  revisada_el: string | null;
  revision_error: string | null;
};

/** La temporada abierta, o null si no hay ninguna (entonces no se pinta nada de preinscripciones). */
export async function temporadaAbierta(supabase: SupabaseClient<Database>): Promise<TemporadaPreinscripcion | null> {
  const { data } = await supabase
    .from("preinscripcion_temporada")
    .select("id, nombre, hoja_id, revisada_el, revision_error")
    .is("cerrada_el", null)
    .maybeSingle();
  return data;
}

/**
 * El estado de cada inscripción en una temporada. Las que no tienen marca no
 * vienen en el mapa: son `sin`. Se pide por lista de inscripciones (una
 * academia, una clase) para no depender del tope de 1.000 filas.
 */
export async function preinscripcionesDe(
  supabase: SupabaseClient<Database>,
  temporadaId: number,
  inscripcionIds: number[],
): Promise<Map<number, EstadoPreinscripcion>> {
  const mapa = new Map<number, EstadoPreinscripcion>();
  if (inscripcionIds.length === 0) return mapa;
  const { data } = await supabase
    .from("preinscripcion")
    .select("inscripcion_id, estado")
    .eq("temporada_id", temporadaId)
    .in("inscripcion_id", inscripcionIds);
  for (const p of data ?? []) mapa.set(p.inscripcion_id, p.estado as EstadoPreinscripcion);
  return mapa;
}

/** Cada cuánto debe llegar la hoja. Si la última lectura es más vieja que el doble, algo se detuvo. */
export const HORAS_ENTRE_REVISIONES = 4;

/** ¿La última lectura de la hoja ya está demasiado vieja? (o nunca hubo una) */
export function revisionAtrasada(revisadaEl: string | null, ahora = Date.now()) {
  if (!revisadaEl) return true;
  return ahora - new Date(revisadaEl).getTime() > HORAS_ENTRE_REVISIONES * 2 * 3600 * 1000;
}

/**
 * De un enlace de Google Sheets (o del id pelado) saca el id de la hoja.
 * "https://docs.google.com/spreadsheets/d/ABC123/edit?gid=1" → "ABC123".
 */
export function idDeHoja(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(t) ? t : null;
}
