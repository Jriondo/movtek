-- ================================================================================
--  ARREGLO · La portada pública no muestra Misión/Visión/Valores (ni otros textos)
--  aunque en el editor sí aparezcan y diga "Guardado".
--
--  CAUSA: al reforzar la seguridad quedó SOLO la política de ESCRITURA de
--  'site_content' / 'site_media'. La LECTURA pública (visitante sin iniciar sesión)
--  necesita su propia política; si no existe, la portada no puede leer el contenido
--  por empresa y muestra los textos por defecto.
--
--  QUÉ HACE: repone SOLO la LECTURA pública (anónima). La escritura sigue protegida
--  (solo superadmin o alguien de esa misma empresa). Es SEGURO: no borra datos.
--
--  CÓMO CORRER: Supabase -> SQL Editor -> New query -> pegar TODO -> RUN. Una sola vez.
-- ================================================================================

-- Contenido de las portadas (textos: misión, visión, valores, descripción, contacto…)
alter table site_content enable row level security;
drop policy if exists "site_content_read" on site_content;
create policy "site_content_read" on site_content
  for select to anon, authenticated using ( true );

-- Medios de las portadas (galería, documentos, logos de clientes/aliados…)
alter table site_media enable row level security;
drop policy if exists "site_media_read" on site_media;
create policy "site_media_read" on site_media
  for select to anon, authenticated using ( true );
