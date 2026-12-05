-- ================================================================================
--  🚨 PARCHE DE SEGURIDAD CRÍTICO · Movtek
--  Cierra una falla por la que un usuario cualquiera (ej. un conductor) podía
--  ascenderse a sí mismo a SUPERADMIN y ver/editar TODAS las empresas.
--
--  Correr UNA vez: Supabase -> SQL Editor -> New query -> pegar -> RUN.
--  Es SEGURO: no borra datos, solo corrige permisos.
-- ================================================================================

-- ¿Quién puede gestionar usuarios? Solo superadmin o admin de empresa.
create or replace function mv_gestiona_usuarios() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuarios
    where lower(email) = mv_email()
      and rol in ('admin','admin_empresa')
      and coalesce(estado,'activo') <> 'inactivo'
  );
$$;
grant execute on function mv_gestiona_usuarios() to authenticated;

-- Quitamos la política antigua (demasiado abierta: dejaba a cualquiera editarse).
drop policy if exists "rls_usuarios" on usuarios;
drop policy if exists "dev_usuarios_all" on usuarios;

-- VER: cada quien ve su empresa y su propia ficha (necesario para iniciar sesión).
drop policy if exists "usuarios_select" on usuarios;
create policy "usuarios_select" on usuarios for select to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) or lower(email) = mv_email() );

-- CREAR: solo superadmin, o admin de empresa dentro de SU empresa.
--   Un admin de empresa NUNCA puede crear un superadmin ('admin').
drop policy if exists "usuarios_insert" on usuarios;
create policy "usuarios_insert" on usuarios for insert to authenticated
  with check (
    mv_es_admin()
    or ( mv_gestiona_usuarios() and mv_pertenece(empresa_id) and coalesce(rol,'') <> 'admin' )
  );

-- EDITAR: igual. El "with check" impide ascender a nadie (ni a sí mismo) a superadmin.
drop policy if exists "usuarios_update" on usuarios;
create policy "usuarios_update" on usuarios for update to authenticated
  using (
    mv_es_admin()
    or ( mv_gestiona_usuarios() and mv_pertenece(empresa_id) )
  )
  with check (
    mv_es_admin()
    or ( mv_gestiona_usuarios() and mv_pertenece(empresa_id) and coalesce(rol,'') <> 'admin' )
  );

-- BORRAR: solo superadmin, o admin de empresa dentro de SU empresa.
drop policy if exists "usuarios_delete" on usuarios;
create policy "usuarios_delete" on usuarios for delete to authenticated
  using (
    mv_es_admin()
    or ( mv_gestiona_usuarios() and mv_pertenece(empresa_id) )
  );

-- ================================================================================
--  BONUS: la verificación pública de FUEC (QR) devolvía TODA la configuración
--  interna de la empresa. Ahora devuelve solo lo necesario para verificar.
-- ================================================================================
create or replace function verificar_fuec(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_f fuec; v_e empresas;
begin
  select * into v_f from fuec where id = p_id;
  if not found then return null; end if;
  select * into v_e from empresas where id = v_f.empresa_id;
  return jsonb_build_object(
    'fuec', to_jsonb(v_f),
    'empresa', jsonb_build_object(
      'nombre', v_e.nombre,
      'nit', v_e.nit,
      'logo_url', v_e.logo_url,
      'slug', v_e.slug,
      'color_primario', v_e.color_primario,
      'telefonos', v_e.telefonos,
      'ciudad', v_e.ciudad
    )
  );
end; $$;
grant execute on function verificar_fuec(uuid) to anon, authenticated;
