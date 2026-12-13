-- ============================================================
--  LIMPIAR RUTAS VIEJAS DEL PLAN DE RODAMIENTO
-- ------------------------------------------------------------
--  Borra TODAS las rutas con fecha ANTERIOR A HOY, para dejar el
--  plan limpio de ahora en adelante.
--
--  ⚠️ Esto NO se puede deshacer. Se eliminan también las que ya
--     estaban terminadas (historial). Es lo que pediste: empezar
--     limpio desde hoy.
--
--  Correr UNA vez en: Supabase → SQL Editor → New query → Run.
-- ============================================================

-- (1) OPCIONAL: ver cuántas se van a borrar ANTES de hacerlo.
--     Puedes correr solo esta línea primero para revisar el número.
select count(*) as rutas_viejas_a_borrar
from rodamiento
where fecha < current_date;

-- (2) BORRAR todas las rutas anteriores a hoy.
delete from rodamiento
where fecha < current_date;

-- (3) Confirmación: debe quedar 0.
select count(*) as rutas_viejas_restantes
from rodamiento
where fecha < current_date;
