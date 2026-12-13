"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { ESTADO_PREINSCRIPCION, type EstadoPreinscripcion } from "@/lib/preinscripciones";
import { marcarPreinscripcion } from "./actions";

const ESTILO: Record<EstadoPreinscripcion, string> = {
  preinscrito: "bg-lime/30 text-[#3a4500] ring-lime",
  no_continua: "bg-destructive/10 text-destructive ring-destructive/30",
  sin: "bg-transparent text-muted-foreground ring-border",
};

/** Un clic: lo que no está preinscrito pasa a preinscrito; lo demás vuelve a «sin preinscribir». */
const SIGUIENTE: Record<EstadoPreinscripcion, EstadoPreinscripcion> = {
  sin: "preinscrito",
  preinscrito: "sin",
  no_continua: "sin",
};

/**
 * La etiqueta de preinscripción de un niño. Para quien edita academias es un
 * botón: un clic la pone o la quita. Para recepción es solo la etiqueta.
 * Se usa igual en la matrícula y en la lista de cada clase.
 */
export function PreinscripcionChip({
  inscripcionId,
  estado,
  nombre,
  puedeEditar,
}: {
  inscripcionId: number;
  estado: EstadoPreinscripcion;
  nombre: string;
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Se pinta el cambio de una y se devuelve si el servidor lo rechaza.
  const [visto, setVisto] = useState(estado);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setVisto(estado), [estado]);

  const cuerpo = (
    <>
      {visto === "preinscrito" && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
      {visto === "no_continua" && <X className="size-3.5" strokeWidth={3} aria-hidden />}
      {ESTADO_PREINSCRIPCION[visto]}
    </>
  );
  const clase = `inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold whitespace-nowrap ring-1 ${ESTILO[visto]}`;

  if (!puedeEditar) return <span className={clase}>{cuerpo}</span>;

  const destino = SIGUIENTE[visto];
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        type="button"
        disabled={pending}
        aria-pressed={visto === "preinscrito"}
        aria-label={`${nombre}: ${ESTADO_PREINSCRIPCION[visto]}. Clic para dejarlo como ${ESTADO_PREINSCRIPCION[destino].toLowerCase()}.`}
        title={destino === "preinscrito" ? "Clic para marcarlo preinscrito" : "Clic para quitar la marca"}
        className={`${clase} cursor-pointer transition hover:shadow-sm disabled:opacity-60`}
        onClick={() => {
          const antes = visto;
          setError(null);
          setVisto(destino);
          start(async () => {
            const r = await marcarPreinscripcion(inscripcionId, destino);
            if (r.error) {
              setVisto(antes);
              setError(r.error);
            } else router.refresh();
          });
        }}
      >
        {cuerpo}
      </button>
      {error && <span role="alert" className="text-destructive text-[11px]">{error}</span>}
    </span>
  );
}
