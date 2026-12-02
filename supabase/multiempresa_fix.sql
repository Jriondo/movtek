-- =====================================================================
--  MULTI-EMPRESA: acceso a datos de TODAS las empresas del usuario
--  (antes el RLS ataba cada persona a UNA sola empresa -> por eso Valeria
--   veía Santiago aunque entrara por /e/transmovilisate).
--  Correr COMPLETO en Supabase -> SQL Editor. Es idempotente.
-- =====================================================================

-- ¿El usuario actual pertenece a ESTA empresa? (cualquiera de las suyas)
create or replace function mv_pertenece(e uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuarios
    where lower(email) = mv_email() and empresa_id = e and coalesce(estado,'activo') <> 'inactivo'
  );
$$;
grant execute on function mv_pertenece(uuid) to authenticated;

-- Reaplica la política de cada tabla con empresa_id usando la nueva regla.
do $$
declare
  t text;
  tablas text[] := array[
    'clientes_maestros','conductores','propietarios','empresas_transportadoras',
    'vehiculos','fuec','preoperacionales','rodamiento','rutas_maestras',
    'mantenimiento_plan','mantenimiento_registro','cobros','vehiculo_documentos'
  ];
begin
  foreach t in array tablas loop
    if to_regclass(t) is not null then
      execute format('alter table %I enable row level security', t);
      execute format('drop policy if exists "dev_%s_all" on %I', t, t);
      execute format('drop policy if exists "rls_%s" on %I', t, t);
      execute format($f$create policy "rls_%s" on %I for all to authenticated
        using ( mv_es_admin() or mv_pertenece(empresa_id) )
        with check ( mv_es_admin() or mv_pertenece(empresa_id) )$f$, t, t);
    end if;
  end loop;
end $$;

-- usuarios: sus empresas + su propia ficha (para iniciar sesión)
alter table usuarios enable row level security;
drop policy if exists "dev_usuarios_all" on usuarios;
drop policy if exists "rls_usuarios" on usuarios;
create policy "rls_usuarios" on usuarios for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) or lower(email) = mv_email() )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );

-- empresas: cada quien las suyas; solo el admin crea/edita
alter table empresas enable row level security;
drop policy if exists "dev_empresas_all" on empresas;
drop policy if exists "rls_empresas" on empresas;
create policy "rls_empresas" on empresas for all to authenticated
  using ( mv_es_admin() or mv_pertenece(id) )
  with check ( mv_es_admin() );
