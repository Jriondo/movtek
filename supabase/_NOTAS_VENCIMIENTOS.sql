-- Notas de los vencimientos de documentos (módulo de mantenimiento).
-- Cuando mantenimiento marca que un documento "se actualizó" o "se aplazó" (con motivo),
-- se guarda aquí para que lo vea TODO el mundo (administrador y rol de mantenimiento).
-- Es una sola fila global (ajustes.id = 1), igual que el catálogo de vehículos.
--
-- Córrelo UNA vez en Supabase (SQL Editor). Mientras no se corra, la app funciona igual
-- pero las notas quedan solo en el dispositivo (no se comparten).

alter table public.ajustes add column if not exists mant_venc_notas jsonb not null default '{}'::jsonb;

-- Asegura que exista la fila única id = 1 (por si está vacía).
insert into public.ajustes (id) values (1) on conflict (id) do nothing;
