-- ============================================================
--  PERMISO: iniciar / finalizar rutas desde la APP (conductor/propietario)
-- ------------------------------------------------------------
--  Problema: el conductor (o propietario) VE sus rutas del plan de rodamiento,
--  pero al tocar "Iniciar" o "Terminar" la base de datos no aplica el cambio
--  ("permiso insuficiente"). Es porque la política de ESCRITURA (RLS) de la
--  tabla 'rodamiento' no está permitiendo a esos roles modificar la fila.
--
--  Esta corrección vuelve a crear las políticas correctas de 'rodamiento':
--    • LEER  : cualquier miembro de la empresa (o superadmin).
--    • ESCRIBIR (crear / iniciar / finalizar / editar): superadmin, o
--      admin_empresa, operativo, conductor o propietario de ESA empresa.
--
--  Requisitos (ya existen si corriste la seguridad anterior):
--    mv_es_admin(), mv_pertenece(uuid), mv_rol_en(uuid).
--  Es seguro ejecutarlo varias veces.
-- ============================================================

alter table rodamiento enable row level security;

-- Quita políticas previas de 'rodamiento' (viejas y nuevas) para dejar solo las correctas.
drop policy if exists "dev_rodamiento_all" on rodamiento;
drop policy if exists "rls_rodamiento"     on rodamiento;
drop policy if exists "rodamiento_sel"     on rodamiento;
drop policy if exists "rodamiento_wr"      on rodamiento;

-- LEER: cualquier miembro de la empresa (o superadmin).
create policy "rodamiento_sel" on rodamiento for select to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) );

-- ESCRIBIR (crear / iniciar / finalizar / editar):
create policy "rodamiento_wr" on rodamiento for all to authenticated
  using (
    mv_es_admin()
    or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','conductor','propietario']::text[])
  )
  with check (
    mv_es_admin()
    or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','conductor','propietario']::text[])
  );

-- ------------------------------------------------------------
--  (Opcional) Ver qué políticas quedaron en 'rodamiento':
--    select polname, cmd from pg_policies where tablename = 'rodamiento';
-- ============================================================
