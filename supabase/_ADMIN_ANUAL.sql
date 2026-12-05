-- ============================================================
--  VALOR DE ADMINISTRACIÓN POR AÑO (para los Cobros)
--
--  Guarda, por empresa y por año, el valor mensual que se cobra a cada
--  vehículo. Lo fija el ADMINISTRATIVO (superadmin o administrador de la
--  empresa). Los demás solo lo pueden ver.
--
--  Supabase -> SQL Editor -> New query -> pegar TODO -> RUN. Seguro.
-- ============================================================

create table if not exists cobros_admin_anual (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid references empresas(id) on delete cascade,
  anio int not null,
  valor numeric default 0,
  updated_at timestamptz default now(),
  unique (empresa_id, anio)
);

alter table cobros_admin_anual enable row level security;

-- Borra políticas previas (por si se corre dos veces)
do $$ declare pol record; begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='cobros_admin_anual' loop
    execute format('drop policy if exists %I on cobros_admin_anual', pol.policyname);
  end loop;
end $$;

-- Ver: superadmin o quien pertenezca a la empresa.
create policy "admin_anual_select" on cobros_admin_anual for select to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) );

-- Crear / editar / borrar: superadmin o el ADMINISTRATIVO de esa empresa.
create policy "admin_anual_insert" on cobros_admin_anual for insert to authenticated
  with check ( mv_es_admin() or (mv_gestiona_usuarios() and mv_pertenece(empresa_id)) );
create policy "admin_anual_update" on cobros_admin_anual for update to authenticated
  using ( mv_es_admin() or (mv_gestiona_usuarios() and mv_pertenece(empresa_id)) )
  with check ( mv_es_admin() or (mv_gestiona_usuarios() and mv_pertenece(empresa_id)) );
create policy "admin_anual_delete" on cobros_admin_anual for delete to authenticated
  using ( mv_es_admin() or (mv_gestiona_usuarios() and mv_pertenece(empresa_id)) );

notify pgrst, 'reload schema';
