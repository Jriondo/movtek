-- ============================================================
--  FACTURACIÓN DE MOVTEK (pagos de las empresas a la plataforma)
--  ------------------------------------------------------------
--  Qué hace: te permite llevar el control de cuánto te paga cada
--  empresa por usar Movtek, y marcar qué empresas ya pagaron y
--  cuáles están pendientes. El cobro de cada empresa empieza UN
--  MES después de haberla creado y se repite cada mes.
--
--  SOLO TÚ (superadministradora, rol 'admin') puedes ver y editar
--  esta información. Ninguna empresa ve esto.
--
--  CÓMO CORRERLO:
--    Supabase → SQL Editor → New query → pega TODO → Run.
--  Es idempotente: puedes correrlo varias veces sin problema.
-- ============================================================

-- ---------- 1) Valor mensual por empresa (en la tabla 'empresas') ----------
-- Cuánto te paga esta empresa cada mes por la plataforma.
alter table empresas add column if not exists plataforma_valor numeric;
-- Desde cuándo se le empieza a cobrar (opcional). Si lo dejas vacío, se usa
-- la fecha en que creaste la empresa. Úsalo si quieres empezar a cobrar
-- desde otra fecha (p. ej. empresas que ya existían antes).
alter table empresas add column if not exists plataforma_desde date;
-- ¿Se le factura la plataforma a esta empresa? (por si alguna es cortesía/demo)
alter table empresas add column if not exists plataforma_activa boolean default true;

-- ---------- 2) Tabla de pagos de plataforma ----------
-- Se guarda una fila por cada mes que una empresa te PAGA (o cuando le
-- pones una nota a un mes). Los meses pendientes se calculan solos en la
-- app a partir de la fecha de creación de cada empresa; no hace falta
-- crearlos aquí.
create table if not exists pagos_plataforma (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  periodo     text not null,                 -- mes facturado, formato 'AAAA-MM' (ej: '2026-03')
  monto       numeric,                        -- valor de ese mes (se guarda tal cual al marcar)
  estado      text not null default 'pagado', -- 'pagado' | 'pendiente'
  fecha_pago  date,                           -- cuándo pagó la empresa
  nota        text,                           -- nota opcional (medio de pago, observaciones)
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  unique (empresa_id, periodo)
);

create index if not exists pagos_plataforma_empresa_idx on pagos_plataforma (empresa_id);

-- ---------- 3) Seguridad (RLS): SOLO el superadministrador Movtek ----------
-- Usa la función mv_es_admin() que ya existe en tu base.
alter table pagos_plataforma enable row level security;
do $$ declare pol record; begin
  for pol in select policyname from pg_policies
             where schemaname = 'public' and tablename = 'pagos_plataforma' loop
    execute format('drop policy if exists %I on pagos_plataforma', pol.policyname);
  end loop;
end $$;
-- Ver / crear / editar / borrar: únicamente el superadmin (rol 'admin').
create policy "pagos_plataforma_admin" on pagos_plataforma for all to authenticated
  using ( mv_es_admin() )
  with check ( mv_es_admin() );

-- ---------- 4) Mantener 'updated_at' al día ----------
create or replace function pagos_plataforma_touch() returns trigger
  language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists pagos_plataforma_touch_trg on pagos_plataforma;
create trigger pagos_plataforma_touch_trg before update on pagos_plataforma
  for each row execute function pagos_plataforma_touch();

-- Listo. Ahora en la app te aparecerá el módulo "Facturación Movtek"
-- (solo para ti). Ahí defines el valor mensual de cada empresa y marcas
-- los pagos.
