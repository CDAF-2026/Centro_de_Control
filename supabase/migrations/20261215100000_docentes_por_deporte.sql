-- ============================================================================
-- staff_docentes(): también es docente quien tiene deporte marcado o clases en
-- el planeador, aunque no tenga rol `profesor` ni reglas de pago.
-- ----------------------------------------------------------------------------
-- Camilo Martinez (15-dic-2026): entró como profesor, sin reglas de pago. El
-- 11-dic pasó a coordinador deportivo y con eso dejó de cumplir las tres
-- condiciones. Desapareció de los selectores (no se le podía asignar una clase
-- ni filtrar su cola de cierre) y en /academias salía como "—", con 12 clases a
-- la semana. Es el caso de Willington (0061), pero sin reglas que lo salvaran.
--
-- Cambiar el rol no puede borrar a alguien que sigue dictando. Aditivo: nadie
-- de los que ya salían deja de salir. Misma firma y misma salida, así que
-- `create or replace` alcanza y conserva los permisos.
-- ============================================================================

create or replace function public.staff_docentes(
  p_solo_activos boolean default true
)
returns table (id uuid, nombre text, role public.app_role, activo boolean, deportes public.deporte[])
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nombre, p.role, p.activo, p.deportes
  from public.profiles p
  where (select auth.uid()) is not null
    and (not p_solo_activos or p.activo)
    and (
      p.role = 'profesor'
      -- Tiene marcado qué deporte dicta (lo pone solo el superadministrador).
      or cardinality(p.deportes) > 0
      -- Tiene clases vigentes en el planeador.
      or exists (
        select 1 from public.clase_semanal cs
        where cs.profesor_id = p.id and cs.activa
      )
      -- Cualquier otro rol que tenga con qué pagársele por dictar.
      or exists (
        select 1 from public.profesor_regla r
        where r.profesor_id = p.id and r.activo
      )
      or exists (
        select 1 from public.profesor_compensacion c
        where c.profesor_id = p.id
      )
    )
  order by p.nombre nulls last;
$$;

comment on function public.staff_docentes(boolean) is
  'Quién puede dictar clases: rol profesor, deporte marcado, clases en el planeador o compensación configurada. Devuelve nombre/rol/estado/deportes, nunca cifras.';

notify pgrst, 'reload schema';
