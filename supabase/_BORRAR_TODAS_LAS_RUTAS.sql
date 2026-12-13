-- ============================================================
--  BORRAR TODAS LAS RUTAS DEL PLAN DE RODAMIENTO (empezar en cero)
-- ------------------------------------------------------------
--  Deja el plan de rodamiento VACÍO. A partir de aquí, el proceso
--  automático diario vuelve a llenar la PRÓXIMA SEMANA a partir de
--  los FUEC que estén vigentes (y de los nuevos que crees).
--
--  ⚠️ Esto NO se puede deshacer: borra TODAS las rutas (pasadas,
--     de hoy y futuras), incluido el historial de las terminadas.
--
--  Correr UNA vez en: Supabase → SQL Editor → New query → Run.
-- ============================================================

-- (1) OPCIONAL: ver cuántas hay antes de borrar.
select count(*) as rutas_totales_antes from rodamiento;

-- (2) BORRAR TODAS las rutas.
delete from rodamiento where true;

-- (3) Confirmación: debe quedar 0.
select count(*) as rutas_restantes from rodamiento;

-- ------------------------------------------------------------
--  Después de esto:
--   • El plan queda vacío.
--   • El proceso diario (o abrir el Plan de rodamiento, o el botón
--     "Generar automáticas") vuelve a subir la próxima semana según
--     los FUEC vigentes.
--
--  NOTA: el sistema genera rutas para TODO FUEC que siga vigente,
--  no solo los nuevos. Si hay FUEC viejos/de prueba que NO quieres
--  que generen rutas, anúlalos (estado) o marca su vehículo como
--  "excluir de rutas automáticas".
-- ============================================================
