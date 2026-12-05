-- ============================================================
--  Permite ABRIR el brochure de una cotización con su ENLACE,
--  sin iniciar sesión (para enviárselo a un cliente).
--  Solo devuelve ESA cotización (por su id); NO deja ver la lista.
--  Supabase -> SQL Editor -> New query -> pegar -> RUN. Seguro.
-- ============================================================
create or replace function cotizacion_publica(p_id uuid)
returns setof cotizaciones
language sql security definer set search_path = public as $$
  select * from cotizaciones where id = p_id limit 1;
$$;
grant execute on function cotizacion_publica(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
