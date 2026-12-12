-- ============================================================
--  RUTAS AUTOMÁTICAS DESDE LOS FUEC  (plan de rodamiento)
-- ------------------------------------------------------------
--  El sistema genera las rutas de cada día a partir de los FUEC,
--  según el patrón de días del contrato maestro y respetando los
--  vehículos que se excluyan.
--
--  Correr UNA sola vez. No borra ni cambia datos; solo agrega columnas.
-- ============================================================

-- Contrato maestro (cliente): patrón de operación
--   rodamiento_auto   -> generar rutas automáticas para este contrato (sí/no)
--   dias_operacion    -> días de la semana que opera, como lista de números
--                        0=Domingo 1=Lunes 2=Martes 3=Miércoles 4=Jueves 5=Viernes 6=Sábado
--                        (ej. lunes a viernes = [1,2,3,4,5])
--   trabaja_festivos  -> si trabaja los festivos (sí/no)
alter table clientes_maestros add column if not exists rodamiento_auto  boolean default false;
alter table clientes_maestros add column if not exists dias_operacion   jsonb;
alter table clientes_maestros add column if not exists trabaja_festivos boolean default false;

-- Vehículo: excluir de la generación automática (esas rutas las sube el administrativo)
alter table vehiculos add column if not exists excluir_rodamiento_auto boolean default false;

-- Rodamiento: enlace y marca de la ruta generada
--   fuec_id     -> FUEC que generó la ruta (para no duplicar y poder enlazar)
--   auto        -> la ruta fue generada automáticamente
--   retorno_de  -> si es un viaje de regreso, apunta a la ruta de ida
alter table rodamiento add column if not exists fuec_id    uuid;
alter table rodamiento add column if not exists auto       boolean default false;
alter table rodamiento add column if not exists retorno_de uuid;

create index if not exists idx_rodamiento_fuec on rodamiento (fuec_id);
