-- ============================================================
--  KILOMETRAJE DEL PLAN DE RODAMIENTO (odómetro por servicio)
-- ------------------------------------------------------------
--  Guarda lo que marca el odómetro del vehículo al INICIAR y al
--  FINALIZAR cada servicio. Los km recorridos se calculan solos
--  (final - inicial) y también se guardan para los informes.
--
--    km_inicial    -> odómetro al iniciar el servicio
--    km_final      -> odómetro al finalizar el servicio
--    km_recorrido  -> km_final - km_inicial (recorrido del servicio)
--
--  Correr UNA sola vez. No borra ni cambia datos existentes;
--  solo agrega las columnas. Si ya las agregaste, no pasa nada.
-- ============================================================
alter table rodamiento add column if not exists km_inicial   numeric;
alter table rodamiento add column if not exists km_final     numeric;
alter table rodamiento add column if not exists km_recorrido numeric;

-- ------------------------------------------------------------
--  FASE 2: recorrido por GPS (mapa de por dónde pasó el vehículo)
-- ------------------------------------------------------------
--    recorrido_gps -> lista de puntos {lat, lng, t} que el celular del
--                     conductor va guardando mientras el servicio está en curso
--    km_gps        -> distancia calculada con esos puntos (km), estimada por GPS
alter table rodamiento add column if not exists recorrido_gps jsonb;
alter table rodamiento add column if not exists km_gps        numeric;
