-- ================================================================================
--  🔒 CERRAR TABLAS SIN PROTECCIÓN · Movtek
--  Hay tablas que quedaron SIN candado (RLS): con la clave pública, cualquiera
--  podía leerlas, borrarlas o dañarlas. Aquí se les pone candado por empresa.
--
--  Correr UNA vez: Supabase -> SQL Editor -> New query -> pegar -> RUN.
--  Es SEGURO: no borra datos, solo corrige permisos.
-- ================================================================================

-- --------------------------------------------------------------------------------
-- 1) HISTORIAL (bitácora de quién hizo qué).
--    Antes: cualquiera podía leer el historial de TODAS las empresas o borrarlo
--    para tapar sus huellas. Ahora: cada empresa ve el suyo; borrar solo superadmin.
-- --------------------------------------------------------------------------------
alter table historial enable row level security;
drop policy if exists "historial_select" on historial;
create policy "historial_select" on historial for select to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) );
drop policy if exists "historial_insert" on historial;
create policy "historial_insert" on historial for insert to authenticated
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );
drop policy if exists "historial_update" on historial;
create policy "historial_update" on historial for update to authenticated
  using ( mv_es_admin() ) with check ( mv_es_admin() );
drop policy if exists "historial_delete" on historial;
create policy "historial_delete" on historial for delete to authenticated
  using ( mv_es_admin() );

-- --------------------------------------------------------------------------------
-- 2) AJUSTES (logos y config del sistema Movtek). Fila global.
--    Lectura pública (el logo aparece en la pantalla de inicio),
--    pero SOLO el superadmin puede cambiarla.
-- --------------------------------------------------------------------------------
alter table ajustes enable row level security;
drop policy if exists "ajustes_read" on ajustes;
create policy "ajustes_read" on ajustes for select to anon, authenticated using ( true );
drop policy if exists "ajustes_write" on ajustes;
create policy "ajustes_write" on ajustes for all to authenticated
  using ( mv_es_admin() ) with check ( mv_es_admin() );

-- --------------------------------------------------------------------------------
-- 3) DESTINOS (catálogo de ciudades de Colombia, compartido por todas).
--    Antes: cualquiera podía BORRAR el catálogo entero y dañar la creación de
--    FUEC de TODAS las empresas. Ahora: todos lo leen; solo admin lo edita.
-- --------------------------------------------------------------------------------
alter table destinos enable row level security;
drop policy if exists "destinos_read" on destinos;
create policy "destinos_read" on destinos for select to authenticated using ( true );
drop policy if exists "destinos_write" on destinos;
create policy "destinos_write" on destinos for all to authenticated
  using ( mv_gestiona_usuarios() ) with check ( mv_gestiona_usuarios() );

-- --------------------------------------------------------------------------------
-- 4) PUSH_SUBSCRIPTIONS (direcciones para enviar notificaciones).
--    Antes: cualquiera podía leer a quién notificar (correos) o registrar basura.
--    Ahora: cada empresa ve las suyas; cada quien registra la propia.
-- --------------------------------------------------------------------------------
alter table push_subscriptions enable row level security;
drop policy if exists "push_select" on push_subscriptions;
create policy "push_select" on push_subscriptions for select to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) );
drop policy if exists "push_write" on push_subscriptions;
create policy "push_write" on push_subscriptions for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) or empresa_id is null )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) or empresa_id is null );
