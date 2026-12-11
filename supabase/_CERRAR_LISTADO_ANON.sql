-- ============================================================
--  CERRAR ENUMERACIÓN PÚBLICA DEL ALMACÉN (Storage)
-- ------------------------------------------------------------
--  Problema detectado en la auditoría: existe la política "movtek_read"
--  que incluye al rol 'anon' (sin iniciar sesión) para SELECT. Eso permite
--  a cualquiera LISTAR todos los archivos (SOAT, licencias, firmas, docs)
--  de todas las empresas a través de la API de storage.
--
--  Arreglo: quitar esa política. Los usuarios CONECTADOS siguen con acceso
--  por la política "movtek_select" (ya existe). Las imágenes/logos públicos
--  SE SIGUEN VIENDO, porque se sirven por enlace directo del bucket público
--  (ese camino NO usa esta política).
--
--  Correr UNA vez: Supabase → SQL Editor → New query → pegar → RUN.
--  Es seguro: no borra archivos.
-- ============================================================

drop policy if exists "movtek_read" on storage.objects;

-- (Opcional) Verifica que ya NO quede ninguna política con rol 'anon' en storage:
-- select pol.polname, pol.polcmd, r.rolname
-- from pg_policy pol
-- join pg_class c on c.oid = pol.polrelid
-- join pg_namespace n on n.oid = c.relnamespace
-- left join pg_roles r on r.oid = any(pol.polroles)
-- where n.nspname = 'storage' and c.relname = 'objects' and r.rolname = 'anon';
