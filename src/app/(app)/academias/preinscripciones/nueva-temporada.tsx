"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { abrirTemporadaPreinscripcion, type AcademiaFormState } from "../actions";

const CAMPO = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm";

/**
 * Abrir la temporada siguiente — solo el superadministrador. Va plegado: se usa
 * dos veces al año y cerrar la temporada actual no se deshace desde la pantalla.
 */
export function NuevaTemporada({ actual }: { actual: string | null }) {
  const [state, action, pending] = useActionState<AcademiaFormState, FormData>(abrirTemporadaPreinscripcion, {});

  return (
    <details className="ring-foreground/[0.06] bg-card rounded-xl shadow-sm ring-1">
      <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">Abrir una temporada nueva</summary>
      <form action={action} className="border-border space-y-4 border-t px-5 py-4">
        <p className="text-muted-foreground text-sm">
          {actual
            ? `Cierra «${actual}»: sus marcas quedan guardadas como historial y todos los niños vuelven a «Sin preinscribir» para la temporada nueva.`
            : "Desde que se abre, cada niño inscrito aparece como «Sin preinscribir» hasta que responda el formulario o se le marque a mano."}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">Nombre de la temporada</span>
            <input name="nombre" required placeholder="Segundo semestre 2027" className={CAMPO} />
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">Enlace de la hoja de respuestas (opcional)</span>
            <input name="hoja" placeholder="https://docs.google.com/spreadsheets/d/…" className={CAMPO} />
          </label>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirmo" value="si" required className="mt-0.5" />
          <span>
            {actual ? `Entiendo que «${actual}» se cierra y la nueva arranca de cero.` : "Abrir la temporada."}
          </span>
        </label>
        {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
        {state.ok && <p role="status" className="text-sm font-semibold">{state.ok}</p>}
        <Button type="submit" disabled={pending}>{pending ? "Abriendo…" : "Abrir temporada"}</Button>
      </form>
    </details>
  );
}
