-- ============================================================
--  NOTAS DE VENCIMIENTOS DE DOCUMENTOS (módulo de mantenimiento)
-- ------------------------------------------------------------
--  Cuando mantenimiento marca que un documento "se actualizó" o "se aplazó"
--  (con su motivo), se guarda aquí para que lo vean el administrador y el rol
--  de mantenimiento de ESA empresa. Está AISLADO POR EMPRESA (RLS), igual que
--  el resto de las tablas.
--
--  Requisito: haber corrido antes 'rls_aislar_empresas.sql' (crea las funciones
--  mv_es_admin() y mv_pertenece()). Córrelo UNA vez en Supabase (SQL Editor).
--  Mientras no se corra, la app funciona pero las notas quedan solo en el equipo.
-- ============================================================

create table if not exists public.mantenimiento_venc_notas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  vehiculo_id uuid not null,
  campo       text not null,          -- fecha_venc_soat, fecha_venc_tecnomecanica, etc.
  estado      text,                   -- 'actualizado' | 'aplazado'
  motivo      text,
  por         text,                   -- nombre de quien lo marcó
  fecha       date,                   -- cuándo se marcó
  fecha_doc   date,                   -- fecha de vencimiento del documento en ese momento
  created_at  timestamptz default now(),
  unique (empresa_id, vehiculo_id, campo)
);

alter table public.mantenimiento_venc_notas enable row level security;
drop policy if exists "rls_mantenimiento_venc_notas" on public.mantenimiento_venc_notas;
create policy "rls_mantenimiento_venc_notas" on public.mantenimiento_venc_notas for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );
