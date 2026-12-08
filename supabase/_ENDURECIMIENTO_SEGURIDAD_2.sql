-- ============================================================
--  ENDURECIMIENTO DE SEGURIDAD · PARTE 2  (addendum)
-- ------------------------------------------------------------
--  Correr DESPUÉS de:
--    1) rls_aislar_empresas.sql          (funciones mv_* y aislamiento)
--    2) _ENDURECIMIENTO_SEGURIDAD.sql     (permisos por rol + mv_rol_en)
--
--  Cierra huecos encontrados en la auditoría:
--   0) Elimina políticas viejas "todo permitido" (dev_*_all) que podrían
--      ANULAR los permisos por rol si quedaron de scripts anteriores.
--   1) HISTORIAL (bitácora): se registra desde cualquier rol, pero solo los
--      dueños la leen/borran y NUNCA se edita (integridad de auditoría).
--   2) COTIZACIONES (comerciales de Movtek): solo el superadministrador.
--   3) CONTENIDO PÚBLICO y AVISOS: lectura pública, pero escribir solo el
--      superadmin o el admin/operativo de ESA empresa (antes: cualquiera).
--   4) PUSH_SUBSCRIPTIONS (tokens de dispositivos): se cierra el acceso
--      anónimo (antes estaba abierto a cualquiera).
--
--  Requisito: mv_email(), mv_es_admin(), mv_pertenece(uuid), mv_rol_en(uuid).
-- ============================================================

-- ---------- 0) Quitar políticas viejas "dev_*_all" (using true) ----------
do $$
declare t text; tablas text[] := array[
  'clientes_maestros','conductores','propietarios','empresas_transportadoras',
  'vehiculos','fuec','preoperacionales','rodamiento','rutas_maestras',
  'mantenimiento_plan','mantenimiento_registro','cobros','vehiculo_documentos',
  'usuarios','empresas','historial','cotizaciones'];
begin
  foreach t in array tablas loop
    if to_regclass(t) is not null then
      execute format('drop policy if exists "dev_%s_all" on %I', t, t);
    end if;
  end loop;
end $$;

-- ---------- 1) HISTORIAL (bitácora de auditoría) ----------
alter table historial enable row level security;
drop policy if exists "rls_historial"  on historial;
drop policy if exists "historial_sel"  on historial;
drop policy if exists "historial_ins"  on historial;
drop policy if exists "historial_del"  on historial;
-- Leer: superadmin o admin de la empresa
create policy "historial_sel" on historial for select to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa']::text[]) );
-- Registrar: cualquier miembro de la empresa (así queda traza de todas las acciones)
create policy "historial_ins" on historial for insert to authenticated
  with check ( (select mv_es_admin()) or mv_pertenece(empresa_id) );
-- Borrar (vaciar bitácora): solo superadmin o admin de la empresa
create policy "historial_del" on historial for delete to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa']::text[]) );
-- (No se crea política de UPDATE: una bitácora no se edita.)

-- ---------- 2) COTIZACIONES: solo el superadministrador ----------
-- El enlace público /cotizacion/:id NO se afecta: usa la función cotizacion_publica(uuid).
alter table cotizaciones enable row level security;
drop policy if exists "cotizaciones_all"   on cotizaciones;
drop policy if exists "cotizaciones_admin" on cotizaciones;
create policy "cotizaciones_admin" on cotizaciones for all to authenticated
  using ( (select mv_es_admin()) ) with check ( (select mv_es_admin()) );

-- ---------- 3) CONTENIDO PÚBLICO (portal) y AVISOS ----------
-- Lectura pública se mantiene (site_content_read / site_media_read / avisos_read).
-- Escritura: superadmin, o admin_empresa/operativo de ESA empresa.
-- (El contenido global de Movtek tiene empresa_id NULL -> solo lo edita el superadmin.)
drop policy if exists "site_content_write" on site_content;
create policy "site_content_write" on site_content for all to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) );

drop policy if exists "site_media_write" on site_media;
create policy "site_media_write" on site_media for all to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) );

drop policy if exists "avisos_write" on avisos;
create policy "avisos_write" on avisos for all to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) );

-- ---------- 4) PUSH_SUBSCRIPTIONS: cerrar acceso anónimo ----------
-- El servidor envía las notificaciones con la llave maestra (ignora RLS), así que
-- esto no afecta el envío. Permite empresa_id NULL (suscripción antes de elegir empresa).
alter table push_subscriptions enable row level security;
drop policy if exists dev_push_all   on push_subscriptions;
drop policy if exists "dev_push_all" on push_subscriptions;
drop policy if exists "push_select"  on push_subscriptions;
drop policy if exists "push_rls"     on push_subscriptions;
create policy "push_rls" on push_subscriptions for all to authenticated
  using ( (select mv_es_admin()) or empresa_id is null or mv_pertenece(empresa_id) )
  with check ( (select mv_es_admin()) or empresa_id is null or mv_pertenece(empresa_id) );


-- ============================================================
--  PRUEBAS (apenas corras esto)
-- ------------------------------------------------------------
--  • Superadmin: ve/edita cotizaciones, contenido del sitio y avisos; ve el historial.
--  • Admin de empresa: puede editar el contenido/avisos de SU portal y ver SU historial.
--  • Conductor/propietario: la app sigue funcionando (preoperacionales, documentos,
--    rutas, notificaciones). NO pueden tocar cotizaciones ni el contenido de otra empresa.
--  • El enlace público de una cotización (/cotizacion/:id) sigue abriendo.
-- ============================================================
