-- ============================================================
--  COBROS: abonos (pagos parciales), saldo y plazos
--
--  Agrega columnas nuevas a la tabla cobros. Son aditivas y seguras
--  (no borran ni cambian datos existentes).
--
--    abonado     -> cuánto se ha pagado de ese cobro (para pagos parciales)
--    abonos      -> historial de cada abono [{fecha, monto, metodo, nota}]
--    plazo_hasta -> fecha hasta la que se concedió plazo (no cuenta como vencido)
--    plazo_nota  -> anotación del plazo (se borra sola cuando queda pagado)
--
--  Cómo correr: Supabase -> SQL Editor -> pega TODO -> Run.
-- ============================================================

alter table cobros add column if not exists abonado     numeric default 0;
alter table cobros add column if not exists abonos      jsonb   default '[]'::jsonb;
alter table cobros add column if not exists plazo_hasta date;
alter table cobros add column if not exists plazo_nota  text;

-- Los cobros que ya estaban PAGADOS quedan con abonado = monto (coherencia del saldo).
update cobros set abonado = monto where estado = 'pagado' and coalesce(abonado,0) = 0;
