-- ============================================================
--  REPROGRAMAR RUTAS NO REALIZADAS  (plan de rodamiento)
-- ------------------------------------------------------------
--  Cuando un servicio queda "No realizado" y se reprograma, el
--  servicio NUEVO guarda aquí el id del servicio cancelado (que
--  se conserva como historial). Así quedan enlazados.
--
--  Correr UNA vez. No borra ni cambia datos; solo agrega la columna.
-- ============================================================
alter table rodamiento add column if not exists reprograma_de uuid;
create index if not exists idx_rodamiento_reprograma on rodamiento (reprograma_de);
