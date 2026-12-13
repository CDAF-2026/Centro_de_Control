import Link from "next/link";
import { fechaHoraCorta } from "@/lib/fecha";
import { revisionAtrasada, type TemporadaPreinscripcion } from "@/lib/preinscripciones";

/**
 * El avance de las preinscripciones: cuántos van, la barra y cuándo se revisó
 * la hoja del formulario por última vez. Se usa en la portada de Academias (todo
 * el club), en la matrícula de cada academia y en la pantalla de preinscripciones.
 */
export function PreinscripcionAvance({
  temporada,
  titulo,
  inscritos,
  preinscritos,
  noContinua,
  porRevisar,
  enlace = true,
}: {
  temporada: TemporadaPreinscripcion;
  /** "Preinscripciones" en la portada; el nombre de la academia no hace falta en su propia página. */
  titulo?: string;
  inscritos: number;
  preinscritos: number;
  noContinua: number;
  /** Respuestas del formulario que no cruzaron solas. Null = no mostrar. */
  porRevisar: number | null;
  /** Falso dentro de la propia pantalla de preinscripciones. */
  enlace?: boolean;
}) {
  const pct = inscritos ? Math.round((preinscritos / inscritos) * 100) : 0;
  const faltan = inscritos - preinscritos - noContinua;

  return (
    <section
      aria-label="Avance de preinscripciones"
      className="ring-foreground/[0.06] bg-card space-y-3 rounded-xl p-5 shadow-sm ring-1"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
          {titulo ?? "Preinscripciones"} · {temporada.nombre}
        </p>
        <Revision temporada={temporada} />
      </div>

      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <p className="font-heading text-[26px] leading-none font-bold tabular-nums">
          {preinscritos}
          <span className="text-muted-foreground text-base font-semibold"> de {inscritos}</span>
        </p>
        <p className="text-muted-foreground text-sm">
          {preinscritos === 1 ? "preinscrito" : "preinscritos"} ({pct}%)
          {" · "}
          <span className="tabular-nums">{faltan}</span> sin preinscribir
          {noContinua > 0 && (
            <>
              {" · "}
              <span className="text-destructive font-semibold tabular-nums">
                {noContinua} no {noContinua === 1 ? "continúa" : "continúan"}
              </span>
            </>
          )}
        </p>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={inscritos}
        aria-valuenow={preinscritos}
        aria-label={`${preinscritos} de ${inscritos} preinscritos`}
        className="bg-muted flex h-2.5 overflow-hidden rounded-full"
      >
        <span className="bg-lime block h-full" style={{ width: `${inscritos ? (preinscritos / inscritos) * 100 : 0}%` }} />
        {noContinua > 0 && (
          <span className="bg-destructive/70 block h-full" style={{ width: `${(noContinua / inscritos) * 100}%` }} />
        )}
      </div>

      {(enlace || (porRevisar ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {(porRevisar ?? 0) > 0 && (
            <span className="font-semibold text-[#6d4700]">
              {porRevisar === 1
                ? "1 respuesta del formulario por revisar"
                : `${porRevisar} respuestas del formulario por revisar`}
            </span>
          )}
          {enlace && (
            <Link href="/academias/preinscripciones" className="font-semibold underline-offset-2 hover:underline">
              {(porRevisar ?? 0) > 0 ? "Revisarlas →" : "Ver preinscripciones →"}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

/** Cuándo se leyó la hoja. "No hay respuestas nuevas" y "no se pudo leer" no pueden verse igual. */
function Revision({ temporada }: { temporada: TemporadaPreinscripcion }) {
  if (!temporada.hoja_id) {
    return <p className="text-muted-foreground text-xs">Sin formulario conectado: las marcas se ponen a mano.</p>;
  }
  if (temporada.revision_error) {
    return (
      <p role="alert" className="text-destructive text-xs font-semibold">
        No se pudo leer el formulario: {temporada.revision_error}
      </p>
    );
  }
  if (!temporada.revisada_el) {
    return <p className="text-xs font-semibold text-[#6d4700]">El formulario todavía no se ha revisado.</p>;
  }
  const cuando = fechaHoraCorta(temporada.revisada_el);
  return revisionAtrasada(temporada.revisada_el) ? (
    <p className="text-xs font-semibold text-[#6d4700]">
      El formulario no se revisa desde el {cuando}. Debería revisarse cada 4 horas.
    </p>
  ) : (
    <p className="text-muted-foreground text-xs">Formulario revisado por última vez: {cuando} · se revisa cada 4 horas</p>
  );
}
