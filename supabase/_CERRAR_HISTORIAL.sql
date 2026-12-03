-- Cierra la bitácora 'historial' por empresa (cada quien solo ve la suya; admin ve todo).
-- Supabase -> SQL Editor -> New query -> pega esto -> Run.
alter table historial enable row level security;
drop policy if exists "dev_historial_all" on historial;
drop policy if exists "rls_historial" on historial;
create policy "rls_historial" on historial for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );
