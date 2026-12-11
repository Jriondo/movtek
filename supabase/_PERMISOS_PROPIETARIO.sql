-- ============================================================
--  PERMISOS DEL PROPIETARIO (corrige: "new row violates row-level
--  security policy for table 'fuec'")
--
--  El propietario (y el propietario que también es conductor) debe poder:
--    · Generar FUEC            -> tabla fuec
--    · Registrar rutas         -> tabla rodamiento
--    · Hacer preoperacionales  -> tabla preoperacionales
--
--  Estas 3 tablas tenían la escritura cerrada a admin_empresa/operativo
--  (y conductor en 2 de ellas). Aquí se AGREGA 'propietario'.
--  La lectura y el aislamiento por empresa NO cambian.
--
--  Cómo correr: Supabase -> SQL Editor -> pega TODO -> Run.
-- ============================================================

-- FUEC: permitir que el propietario genere sus FUEC
drop policy if exists "fuec_wr" on fuec;
create policy "fuec_wr" on fuec for all to authenticated
  using      ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','propietario']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','propietario']::text[]) );

-- RODAMIENTO (rutas): propietario-conductor puede registrar recorridos
drop policy if exists "rodamiento_wr" on rodamiento;
create policy "rodamiento_wr" on rodamiento for all to authenticated
  using      ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','conductor','propietario']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','conductor','propietario']::text[]) );

-- PREOPERACIONALES: propietario-conductor puede hacer la revisión
drop policy if exists "preoperacionales_wr" on preoperacionales;
create policy "preoperacionales_wr" on preoperacionales for all to authenticated
  using      ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','mantenimiento','conductor','propietario']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','mantenimiento','conductor','propietario']::text[]) );

-- Verificación rápida (opcional): debe listar las 3 políticas *_wr con 'propietario'
-- select tablename, policyname, qual from pg_policies
--  where tablename in ('fuec','rodamiento','preoperacionales') and policyname like '%_wr';
