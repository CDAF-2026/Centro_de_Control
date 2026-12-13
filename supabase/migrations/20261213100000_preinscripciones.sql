-- Preinscripciones en academias (Laura, 11 y 13-dic-2026).
--
-- El club pregunta cada semestre, con un formulario de Google, qué niños siguen
-- en la academia ("RENOVACION DE CUPO 2027"). Esto trae esa respuesta a la
-- matrícula: cada niño inscrito queda «Preinscrito», «No continúa» o «Sin
-- preinscribir», por deporte.
--
--   preinscripcion_temporada  ← un semestre. UNA abierta a la vez; al abrir la
--                               siguiente (con un botón, no por fecha) las marcas
--                               arrancan de cero y lo anterior queda de historial.
--   preinscripcion_respuesta  ← cada deportista de cada respuesta del formulario,
--                               tal cual llegó. Lo que no cruza solo con un niño
--                               queda `por_revisar` (la bandeja).
--   preinscripcion            ← la marca, por INSCRIPCIÓN (niño + academia).
--
-- El formulario no pide documento: el cruce es por NOMBRE, dentro del deporte
-- que dice la respuesta. La regla vive aquí, en SQL, en UNA sola copia: la usan
-- la lectura automática de la hoja, la carga por consola y la bandeja.
-- Nunca se marca adivinando: con dos candidatos, o con ninguno, va a la bandeja.
--
-- Solo agrega: no toca ninguna tabla existente.

-- ── Normalizar un nombre: gemela de `normalizarNombre` (src/lib/registro/match.ts).
-- Minúsculas, sin tildes, sin signos, un solo espacio.
create or replace function private.nombre_norm(p text)
returns text
language sql
immutable
as $$
  select btrim(regexp_replace(regexp_replace(
    translate(lower(coalesce(p, '')),
              'áàäâãéèëêíìïîóòöôõúùüûñç',
              'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9 ]', ' ', 'g'), '\s+', ' ', 'g'));
$$;

-- ── Tablas ───────────────────────────────────────────────────────────────────
create table public.preinscripcion_temporada (
  id             bigint generated always as identity primary key,
  nombre         text not null,
  -- El id de la hoja de respuestas de Google (lo que va entre /d/ y /edit).
  hoja_id        text,
  abierta_el     timestamptz not null default now(),
  abierta_por    uuid references public.profiles (id) on delete set null,
  cerrada_el     timestamptz,
  -- Última lectura BUENA de la hoja, y el último fallo (null si la última fue buena).
  -- Van separados a propósito: "no hay respuestas nuevas" y "no pude leer la hoja"
  -- se arreglan distinto y no pueden verse igual.
  revisada_el    timestamptz,
  revision_error text
);
create unique index preinscripcion_temporada_abierta_uidx
  on public.preinscripcion_temporada ((cerrada_el is null)) where cerrada_el is null;

create table public.preinscripcion_respuesta (
  id             bigint generated always as identity primary key,
  temporada_id   bigint not null references public.preinscripcion_temporada (id) on delete cascade,
  -- Huella de la respuesta (marca temporal + deportista + deporte): leer la hoja
  -- dos veces no la duplica.
  clave          text not null,
  marca_temporal text,
  acudiente      text,
  deportista     text not null,
  deporte        public.deporte,
  respuesta      text,
  continua       boolean not null,
  estado         text not null default 'por_revisar'
                   check (estado in ('aplicada', 'por_revisar', 'descartada')),
  -- Por qué no cruzó sola: nadie se parece · varios se parecen · la hoja no dice un deporte conocido.
  motivo         text check (motivo in ('sin_cruce', 'varios', 'deporte')),
  miembro_id     bigint references public.cliente_miembros (id) on delete set null,
  -- Quién la resolvió desde la bandeja. Null = cruzó sola.
  resuelta_por   uuid references public.profiles (id) on delete set null,
  resuelta_el    timestamptz,
  created_at     timestamptz not null default now(),
  unique (temporada_id, clave)
);
create index preinscripcion_respuesta_estado_idx
  on public.preinscripcion_respuesta (temporada_id, estado);

create table public.preinscripcion (
  id             bigint generated always as identity primary key,
  temporada_id   bigint not null references public.preinscripcion_temporada (id) on delete cascade,
  inscripcion_id bigint not null references public.inscripciones (id) on delete cascade,
  -- `sin` = alguien la quitó a mano (corrige una marca del formulario). Sin fila = sin preinscribir.
  estado         text not null check (estado in ('preinscrito', 'no_continua', 'sin')),
  origen         text not null check (origen in ('formulario', 'manual')),
  respuesta_id   bigint references public.preinscripcion_respuesta (id) on delete set null,
  marcada_por    uuid references public.profiles (id) on delete set null,
  marcada_el     timestamptz not null default now(),
  unique (temporada_id, inscripcion_id)
);
create index preinscripcion_inscripcion_idx on public.preinscripcion (inscripcion_id);

comment on table public.preinscripcion is
  'Marca de preinscripción por inscripción y temporada. Se escribe SOLO por preinscripcion_marcar(), preinscripcion_resolver() y preinscripcion_procesar().';

-- Datos de menores: leer solo quien ve academias; escribir, nadie con sesión
-- (todo va por función). El proyecto da privilegios por defecto a anon y
-- authenticated, así que se quitan explícitamente.
revoke all on public.preinscripcion_temporada, public.preinscripcion_respuesta, public.preinscripcion
  from anon, authenticated;
grant select on public.preinscripcion_temporada, public.preinscripcion_respuesta, public.preinscripcion
  to authenticated;

alter table public.preinscripcion_temporada enable row level security;
alter table public.preinscripcion_respuesta enable row level security;
alter table public.preinscripcion           enable row level security;

create policy "preinscripcion_temporada_select" on public.preinscripcion_temporada for select to authenticated
  using (private.user_role() in ('superadmin', 'coord_admin', 'coord_deportivo', 'recepcion'));
create policy "preinscripcion_respuesta_select" on public.preinscripcion_respuesta for select to authenticated
  using (private.user_role() in ('superadmin', 'coord_admin', 'coord_deportivo', 'recepcion'));
create policy "preinscripcion_select" on public.preinscripcion for select to authenticated
  using (private.user_role() in ('superadmin', 'coord_admin', 'coord_deportivo', 'recepcion'));

-- ── La regla de cruce ────────────────────────────────────────────────────────
-- Candidatos = niños con inscripción ACTIVA en ese deporte cuyo nombre:
--   · es idéntico al escrito (mismas palabras, en cualquier orden) → `exacto`; o
--   · le sobra o le falta algún apellido ("Matías Camacho" ↔ "Matias Camacho
--     Cajiao"): uno contiene al otro y comparten al menos 2 palabras.
-- Un nombre de una sola palabra ("EMMA") no cruza con nadie: va a la bandeja.
create or replace function private.preinscripcion_candidatos(p_deportista text, p_deporte public.deporte)
returns table (miembro_id bigint, exacto boolean)
language sql
stable
set search_path = public
as $$
  with d as (
    select array(select distinct t
                   from unnest(string_to_array(private.nombre_norm(p_deportista), ' ')) t
                  where t <> '') as tk
  ),
  m as (
    select mi.id,
           array(select distinct t
                   from unnest(string_to_array(private.nombre_norm(mi.nombres || ' ' || mi.apellidos), ' ')) t
                  where t <> '') as tk
      from public.cliente_miembros mi
     where exists (select 1
                     from public.inscripciones i
                     join public.academias a on a.id = i.academia_id
                    where i.miembro_id = mi.id and i.activa and a.deporte = p_deporte)
  )
  select m.id, (m.tk @> d.tk and d.tk @> m.tk)
    from m, d
   where cardinality(d.tk) >= 2
     and (m.tk @> d.tk or d.tk @> m.tk)
     and cardinality(array(select unnest(m.tk) intersect select unnest(d.tk))) >= 2;
$$;

-- Pone la marca de una respuesta en las inscripciones dadas y la da por aplicada.
-- Una marca puesta A MANO nunca se pisa desde el formulario: si recepción
-- corrigió algo, la siguiente lectura de la hoja no lo deshace.
create or replace function private.preinscripcion_aplicar(
  p_respuesta bigint, p_inscripciones bigint[], p_actor uuid
)
returns void
language plpgsql
set search_path = public
as $$
declare
  r public.preinscripcion_respuesta;
begin
  select * into r from public.preinscripcion_respuesta where id = p_respuesta for update;
  if not found then
    raise exception 'Esa respuesta no existe.';
  end if;

  insert into public.preinscripcion (temporada_id, inscripcion_id, estado, origen, respuesta_id, marcada_por)
  select r.temporada_id, x, case when r.continua then 'preinscrito' else 'no_continua' end,
         'formulario', r.id, p_actor
    from unnest(p_inscripciones) x
  on conflict (temporada_id, inscripcion_id) do update
     set estado = excluded.estado, respuesta_id = excluded.respuesta_id,
         marcada_por = excluded.marcada_por, marcada_el = now()
   where public.preinscripcion.origen = 'formulario';

  update public.preinscripcion_respuesta
     set estado = 'aplicada', motivo = null,
         miembro_id = (select i.miembro_id from public.inscripciones i where i.id = p_inscripciones[1]),
         resuelta_por = p_actor,
         resuelta_el = case when p_actor is not null then now() end
   where id = r.id;
end;
$$;

-- Intenta cruzar UNA respuesta. Devuelve 'aplicada' o 'por_revisar'.
create or replace function private.preinscripcion_cruzar(p_respuesta bigint)
returns text
language plpgsql
set search_path = public
as $$
declare
  r        public.preinscripcion_respuesta;
  v_n      int;
  v_exact  int;
  v_m      bigint;
  v_insc   bigint[];
begin
  select * into r from public.preinscripcion_respuesta where id = p_respuesta for update;
  if r.deporte is null then
    update public.preinscripcion_respuesta set motivo = 'deporte' where id = r.id;
    return 'por_revisar';
  end if;

  select count(*), count(*) filter (where c.exacto)
    into v_n, v_exact
    from private.preinscripcion_candidatos(r.deportista, r.deporte) c;

  if v_exact = 1 then
    select c.miembro_id into v_m from private.preinscripcion_candidatos(r.deportista, r.deporte) c where c.exacto;
  elsif v_exact = 0 and v_n = 1 then
    select c.miembro_id into v_m from private.preinscripcion_candidatos(r.deportista, r.deporte) c;
  else
    update public.preinscripcion_respuesta
       set motivo = case when v_n = 0 then 'sin_cruce' else 'varios' end
     where id = r.id;
    return 'por_revisar';
  end if;

  select array_agg(i.id) into v_insc
    from public.inscripciones i
    join public.academias a on a.id = i.academia_id
   where i.miembro_id = v_m and i.activa and a.deporte = r.deporte;

  perform private.preinscripcion_aplicar(r.id, v_insc, null);
  return 'aplicada';
end;
$$;

-- ── Leer la hoja: entra el contenido, sale el resumen ────────────────────────
-- `p_valores` = la hoja tal cual la entrega Google (lista de filas; la primera
-- son los títulos). Las columnas se buscan por su TÍTULO, no por su posición: si
-- el club mueve o agrega una pregunta sigue funcionando, y si quita una de las
-- que hacen falta, falla diciéndolo en vez de leer la columna equivocada.
-- Una respuesta del formulario trae hasta cinco deportistas: cada uno es una fila aquí.
-- Idempotente. Además reintenta lo que seguía por revisar: un niño que entró a
-- la academia después de responder ya cruza.
-- `p_simulacro`: calcula, revierte con la excepción SIMULACRO y devuelve el
-- resumen en el mensaje (mismo recurso que siigo_catalogo_aplicar).
create or replace function public.preinscripcion_procesar(p_valores jsonb, p_simulacro boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_temp   bigint;
  v_cols   int[];
  v_cacu   int;
  v_caca   int;
  v_ccon   int;
  v_col    int;
  f        jsonb;
  v_id     bigint;
  v_nombre text;
  v_dep    text;
  v_nuevas int := 0;
  v_res    jsonb;
begin
  select id into v_temp from public.preinscripcion_temporada where cerrada_el is null;
  if v_temp is null then
    raise exception 'No hay una temporada de preinscripciones abierta.';
  end if;

  -- La pregunta de "¿desea continuar?" también dice "deportista" y "academia":
  -- por eso las otras dos la excluyen.
  select array_agg(ord - 1 order by ord) filter (where h like '%deportista%' and h not like '%continuar%'),
         min(ord - 1) filter (where h like '%acudiente%'),
         min(ord - 1) filter (where h like '%academia%' and h not like '%continuar%'),
         min(ord - 1) filter (where h like '%continuar%')
    into v_cols, v_cacu, v_caca, v_ccon
    from (select private.nombre_norm(t.value) as h, t.ordinality::int as ord
            from jsonb_array_elements_text(coalesce(p_valores->0, '[]'::jsonb)) with ordinality t) x;
  if v_cols is null or v_caca is null or v_ccon is null then
    raise exception 'La hoja no trae las columnas esperadas (deportista, academia y si desea continuar). ¿Cambió el formulario?';
  end if;

  for f in
    select t.value from jsonb_array_elements(p_valores) with ordinality t where t.ordinality > 1 order by t.ordinality
  loop
    v_dep := private.nombre_norm(f->>v_caca);
    foreach v_col in array v_cols loop
      v_nombre := btrim(coalesce(f->>v_col, ''));
      continue when private.nombre_norm(v_nombre) = '';
      v_id := null;
      insert into public.preinscripcion_respuesta
        (temporada_id, clave, marca_temporal, acudiente, deportista, deporte, respuesta, continua)
      values (
        v_temp,
        md5(coalesce(f->>0, '') || '|' || private.nombre_norm(v_nombre) || '|' || v_dep),
        f->>0, btrim(f->>v_cacu), v_nombre,
        case v_dep when 'tenis' then 'tenis'::public.deporte when 'padel' then 'padel'::public.deporte end,
        f->>v_ccon,
        -- "SI, DESEO CONTINUAR" → sigue. Cualquier otra respuesta se toma como que no.
        private.nombre_norm(f->>v_ccon) like 'si%'
      )
      on conflict (temporada_id, clave) do nothing
      returning id into v_id;
      if v_id is not null then v_nuevas := v_nuevas + 1; end if;
    end loop;
  end loop;

  for v_id in
    select id from public.preinscripcion_respuesta
     where temporada_id = v_temp and estado = 'por_revisar' order by id
  loop
    perform private.preinscripcion_cruzar(v_id);
  end loop;

  select jsonb_build_object(
           'temporada', v_temp,
           'nuevas', v_nuevas,
           'respuestas', count(*),
           'aplicadas', count(*) filter (where estado = 'aplicada'),
           'por_revisar', count(*) filter (where estado = 'por_revisar'),
           'descartadas', count(*) filter (where estado = 'descartada'))
    into v_res
    from public.preinscripcion_respuesta where temporada_id = v_temp;

  if p_simulacro then
    raise exception 'SIMULACRO %', v_res::text;
  end if;

  update public.preinscripcion_temporada set revisada_el = now(), revision_error = null where id = v_temp;
  return v_res;
end;
$$;

-- Deja escrito que la lectura de la hoja falló (para que la pantalla lo diga).
create or replace function public.preinscripcion_fallo(p_error text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.preinscripcion_temporada set revision_error = left(p_error, 500) where cerrada_el is null;
$$;

revoke all on function public.preinscripcion_procesar(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.preinscripcion_fallo(text) from public, anon, authenticated;
grant execute on function public.preinscripcion_procesar(jsonb, boolean) to service_role;
grant execute on function public.preinscripcion_fallo(text) to service_role;

-- Las piezas internas no se llaman desde fuera: solo desde las funciones de arriba y de abajo.
revoke all on function private.preinscripcion_candidatos(text, public.deporte) from public, anon, authenticated;
revoke all on function private.preinscripcion_aplicar(bigint, bigint[], uuid) from public, anon, authenticated;
revoke all on function private.preinscripcion_cruzar(bigint) from public, anon, authenticated;

-- ── Lo que hace una persona ──────────────────────────────────────────────────
-- Marcar a mano (un clic en la etiqueta). Quien edita academias. Devuelve el
-- estado que tenía. Guarda quién y cuándo, y deja rastro en la bitácora.
create or replace function public.preinscripcion_marcar(p_inscripcion bigint, p_estado text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_temp  bigint;
  v_antes public.preinscripcion;
begin
  if coalesce(private.user_role()::text, '') not in ('superadmin', 'coord_admin', 'coord_deportivo') then
    raise exception 'No tienes permiso para marcar preinscripciones.';
  end if;
  if p_estado is null or p_estado not in ('preinscrito', 'no_continua', 'sin') then
    raise exception 'Ese estado no existe.';
  end if;
  select id into v_temp from public.preinscripcion_temporada where cerrada_el is null;
  if v_temp is null then
    raise exception 'No hay una temporada de preinscripciones abierta.';
  end if;
  if not exists (select 1 from public.inscripciones where id = p_inscripcion and activa) then
    raise exception 'Esa inscripción no existe o está retirada.';
  end if;

  select * into v_antes from public.preinscripcion
   where temporada_id = v_temp and inscripcion_id = p_inscripcion for update;

  insert into public.preinscripcion (temporada_id, inscripcion_id, estado, origen, marcada_por)
  values (v_temp, p_inscripcion, p_estado, 'manual', auth.uid())
  on conflict (temporada_id, inscripcion_id) do update
     set estado = excluded.estado, origen = 'manual', marcada_por = excluded.marcada_por, marcada_el = now();

  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'preinscripcion.marcar', 'inscripciones', p_inscripcion::text,
          case when v_antes.id is null then null
               else jsonb_build_object('estado', v_antes.estado, 'origen', v_antes.origen) end,
          jsonb_build_object('estado', p_estado, 'temporada', v_temp));

  return coalesce(v_antes.estado, 'sin');
end;
$$;

-- Resolver una respuesta de la bandeja: decir a qué inscripción corresponde, o
-- descartarla (`p_inscripcion` null).
create or replace function public.preinscripcion_resolver(p_respuesta bigint, p_inscripcion bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.preinscripcion_respuesta;
begin
  if coalesce(private.user_role()::text, '') not in ('superadmin', 'coord_admin', 'coord_deportivo') then
    raise exception 'No tienes permiso para revisar preinscripciones.';
  end if;
  select * into r from public.preinscripcion_respuesta where id = p_respuesta for update;
  if not found then
    raise exception 'Esa respuesta no existe.';
  end if;
  if r.estado <> 'por_revisar' then
    raise exception 'Esa respuesta ya se resolvió.';
  end if;
  if not exists (select 1 from public.preinscripcion_temporada where id = r.temporada_id and cerrada_el is null) then
    raise exception 'Esa temporada ya se cerró.';
  end if;

  if p_inscripcion is null then
    update public.preinscripcion_respuesta
       set estado = 'descartada', resuelta_por = auth.uid(), resuelta_el = now()
     where id = r.id;
  else
    if not exists (select 1 from public.inscripciones where id = p_inscripcion and activa) then
      raise exception 'Esa inscripción no existe o está retirada.';
    end if;
    perform private.preinscripcion_aplicar(r.id, array[p_inscripcion], auth.uid());
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'preinscripcion.resolver', 'preinscripcion_respuesta', r.id::text,
          jsonb_build_object('deportista', r.deportista, 'acudiente', r.acudiente, 'motivo', r.motivo),
          jsonb_build_object('inscripcion', p_inscripcion));
end;
$$;

-- Abrir la temporada siguiente: SOLO el superadministrador. Cierra la que esté
-- abierta (sus marcas quedan de historial) y la nueva arranca vacía.
create or replace function public.preinscripcion_temporada_abrir(p_nombre text, p_hoja text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  if coalesce(private.user_role()::text, '') <> 'superadmin' then
    raise exception 'Solo el superadministrador abre una temporada de preinscripciones.';
  end if;
  if btrim(coalesce(p_nombre, '')) = '' then
    raise exception 'Ponle un nombre a la temporada.';
  end if;

  update public.preinscripcion_temporada set cerrada_el = now() where cerrada_el is null;
  insert into public.preinscripcion_temporada (nombre, hoja_id, abierta_por)
  values (btrim(p_nombre), nullif(btrim(coalesce(p_hoja, '')), ''), auth.uid())
  returning id into v_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'preinscripcion.temporada.abrir', 'preinscripcion_temporada', v_id::text,
          jsonb_build_object('nombre', btrim(p_nombre), 'hoja', p_hoja));
  return v_id;
end;
$$;

-- La bandeja: lo que está por revisar en la temporada abierta, con sus candidatos.
create or replace function public.preinscripcion_por_revisar()
returns table (
  id bigint, marca_temporal text, acudiente text, deportista text, deporte public.deporte,
  continua boolean, motivo text, candidatos jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if coalesce(private.user_role()::text, '') not in ('superadmin', 'coord_admin', 'coord_deportivo', 'recepcion') then
    raise exception 'No tienes permiso para ver las preinscripciones.';
  end if;
  return query
  select r.id, r.marca_temporal, r.acudiente, r.deportista, r.deporte, r.continua, r.motivo,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'inscripcionId', i.id,
                    'nombre', mi.nombres || ' ' || mi.apellidos,
                    'academia', a.nombre) order by mi.apellidos, mi.nombres)
             from private.preinscripcion_candidatos(r.deportista, r.deporte) c
             join public.cliente_miembros mi on mi.id = c.miembro_id
             join public.inscripciones i on i.miembro_id = mi.id and i.activa
             join public.academias a on a.id = i.academia_id and a.deporte = r.deporte
         ), '[]'::jsonb)
    from public.preinscripcion_respuesta r
    join public.preinscripcion_temporada t on t.id = r.temporada_id and t.cerrada_el is null
   where r.estado = 'por_revisar'
   order by r.id;
end;
$$;

-- El avance por academia, en la temporada abierta (las sumas van en SQL).
create or replace function public.preinscripcion_resumen()
returns table (academia_id bigint, academia text, deporte public.deporte,
               inscritos int, preinscritos int, no_continua int)
language sql
stable
set search_path = public
as $$
  select a.id, a.nombre, a.deporte,
         count(i.id)::int,
         count(p.id) filter (where p.estado = 'preinscrito')::int,
         count(p.id) filter (where p.estado = 'no_continua')::int
    from public.academias a
    join public.inscripciones i on i.academia_id = a.id and i.activa
    join public.cliente_miembros m on m.id = i.miembro_id and m.activo
    left join public.preinscripcion_temporada t on t.cerrada_el is null
    left join public.preinscripcion p on p.inscripcion_id = i.id and p.temporada_id = t.id
   group by a.id, a.nombre, a.deporte
   order by a.deporte, a.nombre;
$$;

revoke all on function public.preinscripcion_marcar(bigint, text) from public, anon;
revoke all on function public.preinscripcion_resolver(bigint, bigint) from public, anon;
revoke all on function public.preinscripcion_temporada_abrir(text, text) from public, anon;
revoke all on function public.preinscripcion_por_revisar() from public, anon;
revoke all on function public.preinscripcion_resumen() from public, anon;
grant execute on function public.preinscripcion_marcar(bigint, text) to authenticated;
grant execute on function public.preinscripcion_resolver(bigint, bigint) to authenticated;
grant execute on function public.preinscripcion_temporada_abrir(text, text) to authenticated;
grant execute on function public.preinscripcion_por_revisar() to authenticated;
grant execute on function public.preinscripcion_resumen() to authenticated, service_role;

-- La primera temporada: la del formulario "RENOVACION DE CUPO 2027".
insert into public.preinscripcion_temporada (nombre, hoja_id)
values ('Primer semestre 2027', '1PSeYAOYtVcu_adCQ4JqBoG_BIZDXhOpucM01SYJyY6Q');
