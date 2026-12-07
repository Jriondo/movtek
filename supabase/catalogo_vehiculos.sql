-- ============================================================================
-- CATÁLOGO PROPIO DE VEHÍCULOS (clases / marcas / líneas que agrega el admin)
-- ----------------------------------------------------------------------------
-- Agrega una columna JSON a la tabla de ajustes del sistema para guardar el
-- catálogo propio. Es GLOBAL para toda la plataforma (una sola fila, id = 1).
--
-- Cómo correrlo (una sola vez):
--   1. Entra a Supabase -> tu proyecto -> "SQL Editor".
--   2. Pega TODO este contenido y presiona "Run".
--   3. Listo: lo que agregues en "⚙️ Catálogo" se verá en todas las empresas
--      y en todos los dispositivos.
--
-- Mientras no corras esto, el catálogo igual funciona, pero solo queda guardado
-- en el navegador donde lo agregaste (no se comparte con los demás).
-- ============================================================================

alter table ajustes add column if not exists catalogo_veh jsonb;

-- Asegura que exista la fila única de ajustes (id = 1).
insert into ajustes (id) values (1) on conflict (id) do nothing;
