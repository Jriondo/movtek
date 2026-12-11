-- ============================================================
--  CERRAR ESCRITURA ABIERTA EN TABLAS GLOBALES (destinos, ajustes)
-- ------------------------------------------------------------
--  La auditoría encontró 2 políticas "todo abierto" (dev_*_all) que dejaban a
--  CUALQUIER usuario conectado (incluso un conductor) modificar o borrar:
--    · destinos  -> catálogo de ciudades (compartido por todas las empresas)
--    · ajustes   -> configuración global (links ISO/Mintransporte, catálogo veh.)
--
--  No es fuga de datos entre empresas (son tablas globales), pero sí un riesgo
--  de que alguien dañe el catálogo. Aquí se deja:
--    · LEER: igual que antes (cualquiera conectado; en 'ajustes' también público).
--    · ESCRIBIR: solo personal de gestión (superadmin, admin de empresa, operativo).
--
--  Requiere las funciones mv_email()/mv_es_admin() (ya existen).
--  Correr UNA vez: Supabase → SQL Editor → pegar → RUN. No borra datos.
-- ============================================================

-- Quién puede ESCRIBIR en catálogos globales: superadmin o personal de gestión.
-- (Se evalúa sobre la tabla usuarios; estas tablas no tienen empresa_id.)
-- Nota: se usa una subconsulta directa porque son tablas globales (sin empresa).

-- ---------- destinos (catálogo de ciudades) ----------
alter table destinos enable row level security;
drop policy if exists "dev_destinos_all" on destinos;
drop policy if exists "destinos_read"    on destinos;
drop policy if exists "destinos_write"   on destinos;
-- Leer: cualquiera conectado (se necesita para llenar formularios).
create policy "destinos_read" on destinos for select to authenticated using ( true );
-- Escribir (insert/update/delete): superadmin, admin de empresa u operativo.
create policy "destinos_write" on destinos for all to authenticated
  using ( exists (select 1 from usuarios u where lower(u.email) = mv_email()
                  and u.rol in ('admin','admin_empresa','operativo')
                  and coalesce(u.estado,'activo') <> 'inactivo') )
  with check ( exists (select 1 from usuarios u where lower(u.email) = mv_email()
                  and u.rol in ('admin','admin_empresa','operativo')
                  and coalesce(u.estado,'activo') <> 'inactivo') );

-- ---------- ajustes (configuración global) ----------
alter table ajustes enable row level security;
drop policy if exists "dev_ajustes_all" on ajustes;
drop policy if exists "ajustes_write"   on ajustes;
-- (Las políticas de LECTURA public_ajustes_select / ajustes_read se dejan como están.)
-- Escribir: superadmin, admin de empresa u operativo.
create policy "ajustes_write" on ajustes for all to authenticated
  using ( exists (select 1 from usuarios u where lower(u.email) = mv_email()
                  and u.rol in ('admin','admin_empresa','operativo')
                  and coalesce(u.estado,'activo') <> 'inactivo') )
  with check ( exists (select 1 from usuarios u where lower(u.email) = mv_email()
                  and u.rol in ('admin','admin_empresa','operativo')
                  and coalesce(u.estado,'activo') <> 'inactivo') );

-- ============================================================
--  COMPROBAR (después de correr): este bloque NO debe mostrar ya 'destinos'
--  ni 'ajustes' con comando '*' (todo abierto).
-- ------------------------------------------------------------
-- select c.relname as tabla, pol.polname, pol.polcmd,
--        pg_get_expr(pol.polqual, pol.polrelid) as using_expr
-- from pg_policy pol
-- join pg_class c on c.oid = pol.polrelid
-- join pg_namespace n on n.oid = c.relnamespace
-- where n.nspname='public' and c.relname in ('destinos','ajustes')
-- order by c.relname, pol.polname;
-- ============================================================
