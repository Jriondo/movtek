-- ============================================================
--  Bloqueo de FUEC por mora (cobros vencidos)
--  Supabase → SQL Editor → New query → pega todo → Run.
-- ============================================================

-- Modo de bloqueo a nivel de empresa: 'off' | 'todos' | 'seleccion'
alter table empresas add column if not exists fuec_bloqueo_modo text default 'off';

-- Marca por vehículo (se usa cuando el modo es 'seleccion').
alter table vehiculos add column if not exists bloquear_fuec_mora boolean default false;
