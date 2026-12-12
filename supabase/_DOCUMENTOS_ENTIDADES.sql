-- ============================================================
--  DOCUMENTOS DE ENTIDADES (clientes/maestros, transportadoras, conductores)
--  Mismo esquema y flujo que vehiculo_documentos (subir → pendiente → aprobar/rechazar),
--  pero sirve para CUALQUIER entidad mediante (entidad, entidad_id).
--  Corre este archivo UNA vez en Supabase (SQL Editor).
-- ============================================================

create table if not exists entidad_documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid,
  entidad text,            -- 'cliente' | 'transportadora' | 'conductor'
  entidad_id uuid,
  ref text,                -- nombre/placa para mostrar (p. ej. nombre del conductor)
  tipo text,               -- tipo de documento (contrato, cedula, licencia, rut, ...)
  archivo_url text,
  formato text,            -- 'pdf' | 'img'
  vence date,
  estado text default 'pendiente',     -- 'pendiente' | 'aprobado' | 'rechazado'
  motivo_rechazo text,
  vigente boolean default false,
  subido_por text,
  subido_rol text,
  revisado_por text,
  fecha_revision timestamptz,
  created_at timestamptz default now()
);
create index if not exists idx_entdoc_emp on entidad_documentos (empresa_id);
create index if not exists idx_entdoc_ent on entidad_documentos (entidad, entidad_id);

-- ---------- RLS (mismo criterio que las demás tablas) ----------
-- Leer: cualquier miembro de la empresa (o superadmin).
-- Escribir: superadmin, admin de empresa, operativo y propietario.
alter table entidad_documentos enable row level security;
drop policy if exists "entidad_documentos_sel" on entidad_documentos;
drop policy if exists "entidad_documentos_wr"  on entidad_documentos;
create policy "entidad_documentos_sel" on entidad_documentos for select to authenticated
  using ( (select mv_es_admin()) or mv_pertenece(empresa_id) );
create policy "entidad_documentos_wr" on entidad_documentos for all to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','propietario']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo','propietario']::text[]) );
