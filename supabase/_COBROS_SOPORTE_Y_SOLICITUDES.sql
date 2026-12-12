-- ============================================================
--  COBROS: soporte de pago + solicitudes de plazo (contabilidad → administrativo)
--  Corre este archivo UNA vez en Supabase (SQL Editor).
-- ============================================================

-- Enlace al soporte/comprobante del último pago (foto o PDF). Cada abono también guarda
-- su propio soporte dentro de 'abonos' (jsonb), pero esta columna facilita verlo y exportarlo.
alter table cobros add column if not exists comprobante_url text;

-- Historial de solicitudes de plazo: contabilidad pide, el administrativo aprueba/rechaza.
-- Cada elemento: { id, por, fecha, hasta, nota, estado, resuelto_por, resuelto_fecha, motivo_rechazo }
alter table cobros add column if not exists plazo_solicitudes jsonb default '[]'::jsonb;
