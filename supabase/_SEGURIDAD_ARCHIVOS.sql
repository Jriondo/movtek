-- ================================================================================
--  📁 BLINDAR EL ALMACÉN DE ARCHIVOS (Storage) · Movtek
--  Objetivo: que NADIE sin iniciar sesión pueda LISTAR ni rastrear todos los
--  archivos (SOAT, licencias, firmas, documentos) de todas las empresas.
--
--  Las imágenes y logos SE SIGUEN VIENDO con normalidad (se sirven por su enlace
--  directo); lo que se cierra es la posibilidad de "pedir la lista completa".
--
--  Correr UNA vez: Supabase -> SQL Editor -> New query -> pegar -> RUN.
--  Es SEGURO: no borra archivos, solo ajusta permisos.
-- ================================================================================

-- Solo usuarios CONECTADOS pueden subir archivos.
drop policy if exists "movtek_insert" on storage.objects;
create policy "movtek_insert" on storage.objects for insert to authenticated
  with check ( bucket_id = 'movtek' );

-- Solo usuarios CONECTADOS pueden reemplazar/actualizar archivos.
drop policy if exists "movtek_update" on storage.objects;
create policy "movtek_update" on storage.objects for update to authenticated
  using ( bucket_id = 'movtek' ) with check ( bucket_id = 'movtek' );

-- Solo usuarios CONECTADOS pueden listar/consultar por la API.
-- (La vista pública de imágenes NO usa esto: funciona por el enlace directo.)
drop policy if exists "movtek_select" on storage.objects;
create policy "movtek_select" on storage.objects for select to authenticated
  using ( bucket_id = 'movtek' );

-- Solo usuarios CONECTADOS pueden borrar archivos.
drop policy if exists "movtek_delete" on storage.objects;
create policy "movtek_delete" on storage.objects for delete to authenticated
  using ( bucket_id = 'movtek' );

-- ⚠️ IMPORTANTE (paso manual, 20 segundos):
--  Si en el pasado se creó una regla de "lectura pública" para el almacén,
--  hay que quitarla para cerrar la enumeración. Para revisarlo:
--    Supabase -> Storage -> (bucket "movtek") -> Policies
--    Si ves una política para el rol "anon" o "public" con acción SELECT
--    (suele llamarse "Public Access" o "Allow public read"), BÓRRALA.
--  Deja ACTIVADO el interruptor "Public bucket" para que las imágenes se vean.
