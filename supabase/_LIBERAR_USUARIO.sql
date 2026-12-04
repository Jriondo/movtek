-- ============================================================
--  LIBERAR nombres de usuario del SUPERADMIN
--  El superadministrador entra SOLO por correo: su "nombre de usuario"
--  deja de resolver inicios de sesión, así ese alias (p. ej. "Jesus")
--  queda libre para que cualquier empresa lo use en su plataforma.
--
--  Cómo usarlo: Supabase -> SQL Editor -> New query -> pega esto -> RUN
--  (es seguro, no borra nada)
-- ============================================================

create or replace function email_por_identificador(p_identificador text)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := trim(p_identificador); v_email text;
begin
  if v_id is null or v_id = '' then return null; end if;
  if position('@' in v_id) > 0 then return v_id; end if;
  select email into v_email from usuarios
  where lower(username) = lower(v_id)
    and coalesce(estado,'activo') <> 'inactivo'
    and coalesce(rol,'') <> 'admin'   -- el SUPERADMIN entra SOLO por correo
  order by created_at asc nulls last limit 1;
  return v_email;
end; $$;

grant execute on function email_por_identificador(text) to anon, authenticated;
