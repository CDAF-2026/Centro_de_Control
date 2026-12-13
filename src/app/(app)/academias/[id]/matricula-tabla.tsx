"use client";

import { useState } from "react";
import Link from "next/link";
import type { EstadoPreinscripcion } from "@/lib/preinscripciones";
import { PreinscripcionChip } from "../preinscripcion-chip";

export type FilaMatricula = {
  inscripcionId: number;
  clienteId: number;
  nombre: string;
  edad: number | null;
  desde: string;
  clases: { id: number; etiqueta: string; titulo: string; color: string; fondo: string }[];
  /** Solo se usa si hay una temporada de preinscripciones abierta. */
  preinscripcion: EstadoPreinscripcion;
};

type FiltroPre = "todos" | EstadoPreinscripcion;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * La tabla de la matrícula con buscador por nombre y filtro por veces a la
 * semana. Con una temporada de preinscripciones abierta suma la columna
 * «Preinscripción» y su filtro.
 */
export function MatriculaTabla({
  filas,
  conPreinscripcion = false,
  puedeMarcar = false,
}: {
  filas: FilaMatricula[];
  conPreinscripcion?: boolean;
  puedeMarcar?: boolean;
}) {
  const [q, setQ] = useState("");
  const [veces, setVeces] = useState("todas");
  const [pre, setPre] = useState<FiltroPre>("todos");
  const visibles = filas.filter((f) => {
    if (q && !norm(f.nombre).includes(norm(q))) return false;
    if (conPreinscripcion && pre !== "todos" && f.preinscripcion !== pre) return false;
    const n = f.clases.length;
    if (veces === "0") return n === 0;
    if (veces === "1") return n === 1;
    if (veces === "2") return n === 2;
    if (veces === "3") return n >= 3;
    return true;
  });

  const cuenta = (e: EstadoPreinscripcion) => filas.filter((f) => f.preinscripcion === e).length;
  const filtros: { valor: FiltroPre; texto: string; n: number }[] = [
    { valor: "todos", texto: "Todos", n: filas.length },
    { valor: "preinscrito", texto: "Preinscritos", n: cuenta("preinscrito") },
    { valor: "sin", texto: "Sin preinscribir", n: cuenta("sin") },
  ];
  // «No continúa» solo aparece si alguien respondió que no: hoy nadie.
  if (cuenta("no_continua") > 0) filtros.push({ valor: "no_continua", texto: "No continúan", n: cuenta("no_continua") });
  const columnas = conPreinscripcion ? 6 : 5;

  return (
    <div className="ring-foreground/[0.06] bg-card overflow-hidden rounded-xl shadow-sm ring-1">
      <div className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <input
          id="buscar-matricula"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar niño…"
          aria-label="Buscar niño"
          className="border-input bg-background h-9 min-w-48 flex-1 rounded-md border px-3 text-sm"
        />
        {conPreinscripcion && (
          <div role="group" aria-label="Filtrar por preinscripción" className="bg-muted inline-flex rounded-md p-0.5">
            {filtros.map((f) => (
              <button
                key={f.valor}
                type="button"
                aria-pressed={pre === f.valor}
                onClick={() => setPre(f.valor)}
                className={`h-8 rounded px-2.5 text-xs font-semibold transition-colors ${
                  pre === f.valor ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.texto} <span className="tabular-nums opacity-70">{f.n}</span>
              </button>
            ))}
          </div>
        )}
        <select
          id="filtro-veces"
          aria-label="Veces por semana"
          value={veces}
          onChange={(e) => setVeces(e.target.value)}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
        >
          <option value="todas">Todas las frecuencias</option>
          <option value="1">1 vez a la semana</option>
          <option value="2">2 veces</option>
          <option value="3">3 o más</option>
          <option value="0">Sin ningún día</option>
        </select>
        <span className="text-muted-foreground text-xs tabular-nums">
          {visibles.length} de {filas.length}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className={`w-full text-sm ${conPreinscripcion ? "min-w-[780px]" : "min-w-[620px]"}`}>
          <thead>
            <tr className="border-border text-muted-foreground border-b text-[11px] font-bold tracking-wider uppercase">
              <th className="px-4 py-2.5 text-left">Niño</th>
              <th className="px-2 py-2.5 text-left">Edad</th>
              {conPreinscripcion && <th className="px-2 py-2.5 text-left">Preinscripción</th>}
              <th className="px-2 py-2.5 text-left">Viene</th>
              <th className="px-2 py-2.5 text-left">Por semana</th>
              <th className="px-4 py-2.5 text-left">Desde</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={f.inscripcionId} className="border-t border-[#f0f3f3]">
                <td className="px-4 py-2.5">
                  <Link href={`/clientes/${f.clienteId}`} className="font-semibold hover:underline">{f.nombre}</Link>
                </td>
                <td className="text-muted-foreground px-2 py-2.5 tabular-nums">{f.edad ?? "—"}</td>
                {conPreinscripcion && (
                  <td className="px-2 py-2.5">
                    <PreinscripcionChip
                      inscripcionId={f.inscripcionId}
                      estado={f.preinscripcion}
                      nombre={f.nombre}
                      puedeEditar={puedeMarcar}
                    />
                  </td>
                )}
                <td className="px-2 py-2.5">
                  {f.clases.length === 0 ? (
                    <span className="text-xs font-semibold text-[#6d4700]">sin ningún día</span>
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      {f.clases.map((c) => (
                        <Link
                          key={c.id}
                          href={`/academias/clase/${c.id}`}
                          title={c.titulo}
                          className="inline-flex h-5 items-center rounded-full border-l-[3px] px-2 text-[11px] tabular-nums hover:shadow-sm"
                          style={{ background: c.fondo, borderLeftColor: c.color }}
                        >
                          {c.etiqueta}
                        </Link>
                      ))}
                    </span>
                  )}
                </td>
                <td className="font-heading px-2 py-2.5 font-bold tabular-nums">{f.clases.length}×</td>
                <td className="text-muted-foreground px-4 py-2.5 tabular-nums">{f.desde}</td>
              </tr>
            ))}
            {visibles.length === 0 && (
              <tr>
                <td colSpan={columnas} className="text-muted-foreground px-4 py-8 text-center">Nadie coincide con esa búsqueda.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
