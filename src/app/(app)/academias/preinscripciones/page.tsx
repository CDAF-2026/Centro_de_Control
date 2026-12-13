import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { rolesForModule, can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui/empty-state";
import { puedeAbrirTemporada, temporadaAbierta } from "@/lib/preinscripciones";
import { DEPORTE_NOMBRE } from "../ui";
import { PreinscripcionAvance } from "../preinscripcion-avance";
import { BandejaPreinscripciones, type RespuestaPorRevisar, type NinoInscrito } from "./bandeja";
import { NuevaTemporada } from "./nueva-temporada";

/**
 * Preinscripciones: cómo va el semestre que viene, academia por academia, y la
 * bandeja «Por revisar» — las respuestas del formulario que no cruzaron solas
 * con un niño inscrito (el nombre no coincide, o el niño no está en academias).
 * Nunca se marca adivinando: lo dudoso lo decide una persona aquí.
 */
export default async function PreinscripcionesPage() {
  const profile = await requireRole(rolesForModule("academias"));
  const supabase = await createClient();
  const temporada = await temporadaAbierta(supabase);
  const puedeEditar = can(profile.role, "academias", "edit");
  const puedeAbrir = puedeAbrirTemporada(profile.role);

  const encabezado = (
    <div>
      <Link href="/academias" className="text-muted-foreground text-sm hover:underline">← Academias</Link>
      <h1 className="cdaf-headline mt-1">Preinscripciones</h1>
      <p className="text-muted-foreground mt-1.5 text-sm">
        Quiénes siguen en la academia el próximo semestre, según el formulario del club y lo que se marque a mano.
      </p>
    </div>
  );

  if (!temporada) {
    return (
      <div className="space-y-6">
        {encabezado}
        <EmptyState
          title="No hay una temporada de preinscripciones abierta"
          description="Cuando el club abra las preinscripciones del semestre, el superadministrador abre la temporada aquí."
        />
        {puedeAbrir && <NuevaTemporada actual={null} />}
      </div>
    );
  }

  const [{ data: resumen }, { data: porRevisar, error: errorBandeja }, { data: inscritos }] = await Promise.all([
    supabase.rpc("preinscripcion_resumen"),
    supabase.rpc("preinscripcion_por_revisar"),
    // Todos los niños inscritos, para cuando ninguno de los que se parecen es el correcto.
    supabase
      .from("inscripciones")
      .select("id, academias(nombre, deporte), cliente_miembros(nombres, apellidos)")
      .eq("activa", true),
  ]);

  const filas = resumen ?? [];
  const total = filas.reduce(
    (t, f) => ({
      inscritos: t.inscritos + f.inscritos,
      preinscritos: t.preinscritos + f.preinscritos,
      noContinua: t.noContinua + f.no_continua,
    }),
    { inscritos: 0, preinscritos: 0, noContinua: 0 },
  );

  const respuestas: RespuestaPorRevisar[] = (porRevisar ?? []).map((r) => ({
    id: r.id,
    deportista: r.deportista,
    acudiente: r.acudiente,
    deporte: r.deporte,
    cuando: r.marca_temporal,
    continua: r.continua,
    motivo: r.motivo,
    candidatos: r.candidatos,
  }));
  const ninos: NinoInscrito[] = (inscritos ?? [])
    .map((i) => {
      const a = i.academias as unknown as { nombre: string; deporte: "tenis" | "padel" } | null;
      const m = i.cliente_miembros as unknown as { nombres: string; apellidos: string } | null;
      return a && m ? { inscripcionId: i.id, nombre: `${m.apellidos}, ${m.nombres}`, academia: a.nombre, deporte: a.deporte } : null;
    })
    .filter((n): n is NinoInscrito => n !== null)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  return (
    <div className="space-y-6">
      {encabezado}

      <PreinscripcionAvance
        temporada={temporada}
        titulo="Todo el club"
        inscritos={total.inscritos}
        preinscritos={total.preinscritos}
        noContinua={total.noContinua}
        porRevisar={null}
        enlace={false}
      />

      <section className="space-y-3">
        <h2 className="font-heading text-base font-bold uppercase">Por academia</h2>
        <div className="cdaf-table-wrap">
          <table className="cdaf-table">
            <thead>
              <tr>
                <th>Academia</th>
                <th>Deporte</th>
                <th className="text-right">Inscritos</th>
                <th className="text-right">Preinscritos</th>
                <th className="text-right">Sin preinscribir</th>
                <th className="text-right">No continúan</th>
                <th>Avance</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.academia_id}>
                  <td>
                    <Link href={`/academias/${f.academia_id}`} className="font-semibold hover:underline">
                      {f.academia}
                    </Link>
                  </td>
                  <td>{DEPORTE_NOMBRE[f.deporte]}</td>
                  <td className="text-right tabular-nums">{f.inscritos}</td>
                  <td className="text-right font-semibold tabular-nums">{f.preinscritos}</td>
                  <td className="text-right tabular-nums">{f.inscritos - f.preinscritos - f.no_continua}</td>
                  <td className={`text-right tabular-nums ${f.no_continua > 0 ? "text-destructive font-semibold" : ""}`}>
                    {f.no_continua}
                  </td>
                  <td>
                    <span className="flex items-center gap-2">
                      <span className="bg-muted block h-2 w-28 overflow-hidden rounded-full">
                        <span
                          className="bg-lime block h-full"
                          style={{ width: `${f.inscritos ? (f.preinscritos / f.inscritos) * 100 : 0}%` }}
                        />
                      </span>
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {f.inscritos ? Math.round((f.preinscritos / f.inscritos) * 100) : 0}%
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground text-xs">
          Un niño que está en tenis y en pádel cuenta en cada deporte: la preinscripción es por deporte.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-base font-bold uppercase">
          Por revisar{respuestas.length > 0 && ` (${respuestas.length})`}
        </h2>
        {errorBandeja ? (
          <p role="alert" className="border-destructive/40 bg-destructive/5 text-destructive rounded-xl border px-4 py-3 text-sm">
            No se pudo leer la bandeja: {errorBandeja.message}
          </p>
        ) : respuestas.length === 0 ? (
          <EmptyState
            title="Nada por revisar"
            description="Todas las respuestas del formulario cruzaron con un niño inscrito."
          />
        ) : (
          <BandejaPreinscripciones respuestas={respuestas} ninos={ninos} puedeEditar={puedeEditar} />
        )}
      </section>

      {puedeAbrir && <NuevaTemporada actual={temporada.nombre} />}
    </div>
  );
}
