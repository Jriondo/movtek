-- ============================================================
--  Agrega la HORA opcional de fin a los avisos.
--  Supabase -> SQL Editor -> New query -> pegar esto -> RUN.
--  Es seguro: no borra nada.
-- ============================================================
alter table avisos add column if not exists hasta_hora text;
