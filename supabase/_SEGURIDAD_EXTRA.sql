-- ================================================================================
--  REFUERZO DE SEGURIDAD · Movtek
--  Cierra accesos que estaban demasiado abiertos (sin romper nada).
--  Correr UNA vez: Supabase -> SQL Editor -> New query -> pegar -> RUN.
--  Es SEGURO: no borra datos, solo ajusta permisos.
-- ================================================================================

-- 1) COTIZACIONES: son datos internos de Movtek (precios a prospectos).
--    Antes: cualquier usuario conectado podía verlas. Ahora: SOLO el superadmin.
alter table cotizaciones enable row level security;
drop policy if exists "cotizaciones_all" on cotizaciones;
drop policy if exists "cotizaciones_admin" on cotizaciones;
create policy "cotizaciones_admin" on cotizaciones for all to authenticated
  using ( mv_es_admin() ) with check ( mv_es_admin() );

-- 2) CONTENIDO del sitio (textos/medios de las páginas):
--    La LECTURA sigue siendo pública (las portadas la necesitan),
--    pero ESCRIBIR solo lo puede el superadmin o alguien de ESA misma empresa.
--    Antes: cualquier usuario conectado podía editar la página de CUALQUIER empresa.
drop policy if exists "site_content_write" on site_content;
create policy "site_content_write" on site_content for all to authenticated
  using ( mv_es_admin() or (empresa_id is not null and mv_pertenece(empresa_id)) )
  with check ( mv_es_admin() or (empresa_id is not null and mv_pertenece(empresa_id)) );

drop policy if exists "site_media_write" on site_media;
create policy "site_media_write" on site_media for all to authenticated
  using ( mv_es_admin() or (empresa_id is not null and mv_pertenece(empresa_id)) )
  with check ( mv_es_admin() or (empresa_id is not null and mv_pertenece(empresa_id)) );

-- 3) AVISOS: dejan de ser públicos (ahora requieren inicio de sesión).
--    Escribir avisos: solo el superadmin o alguien de esa empresa.
drop policy if exists "avisos_read" on avisos;
create policy "avisos_read" on avisos for select to authenticated using ( true );
drop policy if exists "avisos_write" on avisos;
create policy "avisos_write" on avisos for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );
