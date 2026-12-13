-- ============================================================
--  SEGUIMIENTO EN VIVO DE VEHÍCULOS (Plan de rodamiento)
-- ------------------------------------------------------------
--  Guarda la ÚLTIMA posición que envía la app del conductor mientras
--  la ruta está "en curso". La plataforma lee esta posición cada
--  ~15 s para mostrar el vehículo en el mapa "En vivo".
--
--  Correr UNA sola vez en: Supabase → SQL Editor → New query → Run.
--  Es seguro ejecutarlo varias veces.
-- ============================================================

-- Última posición conocida de la ruta en curso: { lat, lng, t(ISO) }.
alter table rodamiento add column if not exists pos_actual jsonb;
