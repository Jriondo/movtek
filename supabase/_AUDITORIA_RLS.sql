-- ============================================================
--  AUDITORÍA DE SEGURIDAD · RLS (SOLO LECTURA — no cambia nada)
-- ------------------------------------------------------------
--  Corre cada bloque en: Supabase → SQL Editor → RUN.
--  Sirve para CONFIRMAR que el aislamiento entre empresas está activo.
--  Si algún bloque muestra filas "peligrosas", avísame y te paso el arreglo.
-- ============================================================

-- 1) Tablas SIN RLS activado (deberían salir 0 filas; si sale alguna de datos
--    de empresa, esa tabla está expuesta).
select c.relname as tabla_sin_rls
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity = false
order by 1;

-- 2) Políticas PELIGROSAS que dejan ver/escribir TODO (using = true) a cualquiera.
--    Lo ideal: que NO aparezca ninguna tabla de datos de empresa aquí.
--    (Puede quedar alguna de contenido PÚBLICO a propósito: site_content, avisos,
--     ajustes, fuec público, empresas público — esas son lectura pública esperada.)
select c.relname as tabla, pol.polname as politica, pol.polcmd as comando,
       pg_get_expr(pol.polqual, pol.polrelid) as using_expr,
       pg_get_expr(pol.polwithcheck, pol.polrelid) as check_expr
from pg_policy pol
join pg_class c on c.oid = pol.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and ( pg_get_expr(pol.polqual, pol.polrelid) = 'true'
        or pg_get_expr(pol.polwithcheck, pol.polrelid) = 'true' )
order by c.relname, pol.polname;

-- 3) ¿Existen las funciones de aislamiento? (deberían salir las 5)
select proname as funcion
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in ('mv_email','mv_es_admin','mv_empresa','mv_pertenece','mv_rol_en')
order by 1;

-- 4) Mapa completo: cada tabla, sus políticas y su condición (para revisar a fondo).
select c.relname as tabla, c.relrowsecurity as rls,
       pol.polname as politica, pol.polcmd as cmd,
       pg_get_expr(pol.polqual, pol.polrelid) as using_expr
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy pol on pol.polrelid = c.oid
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname, pol.polname;

-- 5) Almacén de archivos: ¿hay lectura pública (anon) que permita ENUMERAR todo?
--    Si aparece una política SELECT para 'anon'/'public' en storage.objects,
--    conviene quitarla (las imágenes se siguen viendo por enlace directo).
select pol.polname as politica, pol.polcmd as cmd,
       pg_get_expr(pol.polqual, pol.polrelid) as using_expr,
       r.rolname as rol
from pg_policy pol
join pg_class c on c.oid = pol.polrelid
join pg_namespace n on n.oid = c.relnamespace
left join pg_roles r on r.oid = any(pol.polroles)
where n.nspname = 'storage' and c.relname = 'objects'
order by pol.polname;
