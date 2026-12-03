-- ============================================================
--  ACTIVAR AISLAMIENTO POR EMPRESA (RLS) — VERSIÓN ROBUSTA
-- ------------------------------------------------------------
--  Qué hace: cada usuario SOLO ve/edita los datos de SU empresa.
--  El Superadministrador (rol 'admin', Movtek) sigue viendo todo.
--
--  Por qué este script: las políticas viejas de desarrollo tenían
--  nombres abreviados (dev_clientes_all, dev_transportadoras_all,
--  dev_preop_all) que el script anterior NO borraba, así que quedaban
--  abiertas con using(true) y filtraban datos entre empresas. Este
--  script borra TODAS las políticas previas de cada tabla (por su
--  nombre real) y deja solo la de aislamiento. Es idempotente y seguro.
--
--  CÓMO CORRERLO:
--    Supabase → SQL Editor → New query → pega TODO → Run.
--  Luego PRUEBA: superadmin, admin de empresa, propietario y conductor;
--  que cada uno vea sus datos y pueda guardar. Si algo falla, abajo está
--  el ROLLBACK comentado.
-- ============================================================

-- ---------- 1) Funciones de ayuda (leen la ficha del usuario actual) ----------
create or replace function mv_email() returns text
  language sql stable security definer set search_path = public as $$
  select lower(coalesce(auth.email(), auth.jwt() ->> 'email', ''));
$$;

create or replace function mv_es_admin() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuarios
    where lower(email) = mv_email() and rol = 'admin'
      and coalesce(estado,'activo') <> 'inactivo'
  );
$$;

-- ¿El usuario actual pertenece a ESTA empresa? (cualquiera de las suyas, multi-empresa)
create or replace function mv_pertenece(e uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuarios
    where lower(email) = mv_email() and empresa_id = e
      and coalesce(estado,'activo') <> 'inactivo'
  );
$$;

grant execute on function mv_email(), mv_es_admin(), mv_pertenece(uuid) to anon, authenticated;

-- ---------- 2) Tablas con empresa_id: RLS + borrar TODA política vieja + aislar ----------
do $$
declare
  t text;
  pol record;
  tablas text[] := array[
    'clientes_maestros','conductores','propietarios','empresas_transportadoras',
    'vehiculos','fuec','preoperacionales','rodamiento','rutas_maestras',
    'mantenimiento_plan','mantenimiento_registro','cobros','vehiculo_documentos',
    'historial'
  ];
begin
  foreach t in array tablas loop
    if to_regclass(t) is not null then
      execute format('alter table %I enable row level security', t);
      -- Borra CUALQUIER política previa (incluidas las permisivas con nombres viejos).
      for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
        execute format('drop policy if exists %I on %I', pol.policyname, t);
      end loop;
      -- Única política: ver/editar solo lo de su empresa (o todo si es superadmin).
      execute format($f$create policy "rls_%s" on %I for all to authenticated
        using ( mv_es_admin() or mv_pertenece(empresa_id) )
        with check ( mv_es_admin() or mv_pertenece(empresa_id) )$f$, t, t);
    end if;
  end loop;
end $$;

-- ---------- 3) usuarios: su empresa + su propia ficha (para iniciar sesión) ----------
alter table usuarios enable row level security;
do $$ declare pol record; begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='usuarios' loop
    execute format('drop policy if exists %I on usuarios', pol.policyname);
  end loop;
end $$;
create policy "rls_usuarios" on usuarios for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) or lower(email) = mv_email() )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );

-- ---------- 4) empresas: lectura pública (marca/subdominio); solo admin crea/edita ----------
alter table empresas enable row level security;
do $$ declare pol record; begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='empresas' loop
    execute format('drop policy if exists %I on empresas', pol.policyname);
  end loop;
end $$;
-- La metadata de empresa (nombre, logo, color, slug) NO es sensible y se necesita para la
-- marca del login, la web pública y la resolución por subdominio: lectura para todos.
create policy "empresas_select_publico" on empresas for select using ( true );
-- Crear / editar / borrar empresas: SOLO el superadmin Movtek.
create policy "empresas_admin_insert" on empresas for insert to authenticated with check ( mv_es_admin() );
create policy "empresas_admin_update" on empresas for update to authenticated using ( mv_es_admin() ) with check ( mv_es_admin() );
create policy "empresas_admin_delete" on empresas for delete to authenticated using ( mv_es_admin() );

-- ---------- 5) FUEC público por QR: solo vía RPC seguro (no lectura masiva) ----------
-- (La lectura masiva de fuec ya quedó cerrada arriba; la verificación por QR usa este RPC.)
create or replace function verificar_fuec(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_f fuec; v_e empresas;
begin
  select * into v_f from fuec where id = p_id;
  if not found then return null; end if;
  select * into v_e from empresas where id = v_f.empresa_id;
  return jsonb_build_object('fuec', to_jsonb(v_f), 'empresa', to_jsonb(v_e));
end; $$;
grant execute on function verificar_fuec(uuid) to anon, authenticated;

-- NOTA: 'destinos' y 'ajustes' son catálogos GLOBALES (compartidos por todas las empresas)
--       y se dejan como están. 'push_subscriptions' no expone datos de empresa.

-- ============================================================
--  ROLLBACK (solo si algo se rompe): vuelve a abrir todo a autenticados.
-- ============================================================
-- do $$
-- declare t text; tablas text[] := array[
--   'clientes_maestros','conductores','propietarios','empresas_transportadoras',
--   'vehiculos','fuec','preoperacionales','rodamiento','rutas_maestras',
--   'mantenimiento_plan','mantenimiento_registro','cobros','vehiculo_documentos','usuarios','empresas'];
-- begin
--   foreach t in array tablas loop
--     if to_regclass(t) is not null then
--       execute format('drop policy if exists "rls_%s" on %I', t, t);
--       execute format('create policy "dev_%s_all" on %I for all to authenticated using (true) with check (true)', t, t);
--     end if;
--   end loop;
-- end $$;
