"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { Deporte } from "@/lib/database.types";
import { resolverPreinscripcion } from "../actions";
import { DEPORTE_NOMBRE } from "../ui";

export type RespuestaPorRevisar = {
  id: number;
  deportista: string;
  acudiente: string | null;
  deporte: Deporte | null;
  /** La marca temporal tal cual la escribe Google ("12/12/2026 9:15:03"). */
  cuando: string | null;
  continua: boolean;
  motivo: string | null;
  candidatos: { inscripcionId: number; nombre: string; academia: string }[];
};
export type NinoInscrito = { inscripcionId: number; nombre: string; academia: string; deporte: Deporte };

const MOTIVO: Record<string, string> = {
  sin_cruce: "Ningún niño inscrito en ese deporte se llama así.",
  varios: "Hay más de un niño inscrito que se parece.",
  deporte: "El formulario no dice si es tenis o pádel.",
};

/**
 * La bandeja «Por revisar»: cada respuesta del formulario que no cruzó sola.
 * Quien edita academias dice a qué niño corresponde o la descarta. Recepción
 * solo la ve.
 */
export function BandejaPreinscripciones({
  respuestas,
  ninos,
  puedeEditar,
}: {
  respuestas: RespuestaPorRevisar[];
  ninos: NinoInscrito[];
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tipo: "ok" | "mal"; texto: string } | null>(null);
  const [descartando, setDescartando] = useState<number | null>(null);

  function resolver(respuestaId: number, inscripcionId: number | null) {
    setMsg(null);
    start(async () => {
      const r = await resolverPreinscripcion(respuestaId, inscripcionId);
      if (r.error) setMsg({ tipo: "mal", texto: r.error });
      else {
        setMsg({ tipo: "ok", texto: r.ok ?? "Listo." });
        setDescartando(null);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      {msg && (
        <p
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            msg.tipo === "ok" ? "border-lime/50 bg-lime/10" : "border-destructive/40 bg-destructive/5 text-destructive"
          }`}
        >
          {msg.texto}
        </p>
      )}

      <ul className="ring-foreground/[0.06] bg-card overflow-hidden rounded-xl shadow-sm ring-1">
        {respuestas.map((r) => {
          const delDeporte = ninos.filter((n) => !r.deporte || n.deporte === r.deporte);
          return (
            <li key={r.id} className="border-t border-[#f0f3f3] px-4 py-4 first:border-t-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-sm font-semibold">«{r.deportista}»</p>
                <p className="text-muted-foreground text-xs">
                  {[
                    r.deporte ? DEPORTE_NOMBRE[r.deporte] : "Deporte sin decir",
                    r.acudiente ? `Acudiente: ${r.acudiente}` : null,
                    r.cuando ? `Respondió el ${r.cuando}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {!r.continua && (
                  <span className="bg-destructive/10 text-destructive rounded-full px-2 py-0.5 text-[11px] font-semibold">
                    Respondió que NO continúa
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#6d4700]">{MOTIVO[r.motivo ?? ""] ?? "No cruzó sola con un niño inscrito."}</p>

              {puedeEditar && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {r.candidatos.map((c) => (
                    <Button
                      key={c.inscripcionId}
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => resolver(r.id, c.inscripcionId)}
                    >
                      Es {c.nombre} · {c.academia}
                    </Button>
                  ))}
                  <select
                    aria-label={`Escoger el niño inscrito para ${r.deportista}`}
                    className="border-input bg-background h-8 max-w-72 rounded-md border px-2 text-xs"
                    defaultValue=""
                    disabled={pending}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      if (id) resolver(r.id, id);
                      e.target.value = "";
                    }}
                  >
                    <option value="">{r.candidatos.length ? "Es otro niño inscrito…" : "Escoger el niño inscrito…"}</option>
                    {delDeporte.map((n) => (
                      <option key={n.inscripcionId} value={n.inscripcionId}>
                        {n.nombre} · {n.academia}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => setDescartando(descartando === r.id ? null : r.id)}
                  >
                    No está en las academias
                  </Button>
                </div>
              )}

              {descartando === r.id && (
                <div className="border-warning/40 bg-warning/10 mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border p-2.5">
                  <span className="text-xs text-[#6d4700]">
                    ¿Sacar esta respuesta de la bandeja? No se marca a nadie. Si el niño entra después a la academia,
                    se le pone la marca a mano desde la matrícula.
                  </span>
                  <div className="ml-auto flex gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setDescartando(null)}>Cancelar</Button>
                    <Button size="sm" disabled={pending} onClick={() => resolver(r.id, null)}>Sí, sacarla</Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground text-xs">
        Mientras una respuesta siga aquí, el sistema la vuelve a intentar en cada revisión del formulario: si inscriben
        al niño en la academia con ese nombre, cruza sola.
      </p>
    </div>
  );
}
