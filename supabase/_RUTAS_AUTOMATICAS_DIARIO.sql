-- ============================================================
--  RUTAS AUTOMÁTICAS DIARIAS EN EL SERVIDOR (Supabase)
-- ------------------------------------------------------------
--  Hace que el plan de rodamiento se llene SOLO, todos los días,
--  aunque nadie abra la plataforma:
--
--   1) Crea la ruta de cada FUEC vigente para la próxima SEMANA
--      (7 días, un servicio por día). Así un FUEC de un mes se va
--      subiendo semana por semana, no todo de una vez.
--      Si el contrato del cliente define
--      días de operación + "rodamiento automático", respeta ese
--      patrón; si no, se asume TODOS los días. No duplica.
--
--   2) Borra las rutas AUTOMÁTICAS de días YA PASADOS que nunca se
--      iniciaron (quedaron en "programado" y sin hora de inicio):
--      significa que ese día no se hizo la ruta.
--
--  Se corre UNA sola vez en: Supabase → SQL Editor → New query →
--  pega TODO → Run. Es seguro ejecutarlo varias veces.
--  Requiere la extensión pg_cron (se activa abajo).
-- ============================================================

-- ------------------------------------------------------------
-- 0) Columnas necesarias (por si falta correr _RUTAS_AUTOMATICAS.sql)
-- ------------------------------------------------------------
alter table clientes_maestros add column if not exists rodamiento_auto  boolean default false;
alter table clientes_maestros add column if not exists dias_operacion   jsonb;
alter table clientes_maestros add column if not exists trabaja_festivos boolean default false;
alter table vehiculos        add column if not exists excluir_rodamiento_auto boolean default false;

-- Columnas de 'rodamiento' que usa la generación (se crean si faltan).
alter table rodamiento add column if not exists empresa_id       uuid;
alter table rodamiento add column if not exists fecha            date;
alter table rodamiento add column if not exists placa            text;
alter table rodamiento add column if not exists vehiculo_id      uuid;
alter table rodamiento add column if not exists conductor_id     uuid;
alter table rodamiento add column if not exists conductor_nombre text;
alter table rodamiento add column if not exists ruta             text;
alter table rodamiento add column if not exists origen           text;
alter table rodamiento add column if not exists destino          text;
alter table rodamiento add column if not exists empresa_cliente  text;
alter table rodamiento add column if not exists descripcion      text;
alter table rodamiento add column if not exists tipo             text;
alter table rodamiento add column if not exists estado           text default 'programado';
alter table rodamiento add column if not exists hora_inicio      text;
alter table rodamiento add column if not exists fuec_id          uuid;
alter table rodamiento add column if not exists auto             boolean default false;

-- ------------------------------------------------------------
-- 1) Festivo al lunes siguiente (Ley Emiliani). Lunes se queda igual.
--    extract(dow): 0=Domingo .. 6=Sábado (igual que en la app).
-- ------------------------------------------------------------
create or replace function mv_a_lunes(d date) returns date
language sql immutable as $$
  select case when extract(dow from d)::int = 1 then d
              else d + ((8 - extract(dow from d)::int) % 7) end;
$$;

-- ------------------------------------------------------------
-- 2) ¿Es festivo en Colombia? (mismos festivos que usa la app)
-- ------------------------------------------------------------
create or replace function mv_es_festivo_co(d date) returns boolean
language plpgsql immutable as $$
declare
  y int := extract(year from d)::int;
  a int; b int; c int; dd int; e int; f int; g int; h int; i int; k int; l int; m int;
  mes int; dia int; pascua date; fecha date;
begin
  -- Pascua (algoritmo de Butcher/Meeus, calendario gregoriano)
  a := y % 19; b := y / 100; c := y % 100; dd := b / 4; e := b % 4;
  f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19*a + b - dd - g + 15) % 30; i := c / 4; k := c % 4;
  l := (32 + 2*e + 2*i - h - k) % 7; m := (a + 11*h + 22*l) / 451;
  mes := (h + l - 7*m + 114) / 31; dia := ((h + l - 7*m + 114) % 31) + 1;
  pascua := make_date(y, mes, dia);

  -- Fijos
  if d in (make_date(y,1,1), make_date(y,5,1), make_date(y,7,20),
           make_date(y,8,7), make_date(y,12,8), make_date(y,12,25)) then
    return true;
  end if;

  -- Trasladables al lunes (Emiliani): Reyes, San José, San Pedro y San Pablo,
  -- Asunción, Día de la Raza, Todos los Santos, Independencia de Cartagena.
  foreach fecha in array array[
      make_date(y,1,6), make_date(y,3,19), make_date(y,6,29), make_date(y,8,15),
      make_date(y,10,12), make_date(y,11,1), make_date(y,11,11) ] loop
    if d = mv_a_lunes(fecha) then return true; end if;
  end loop;

  -- Basados en Pascua
  if d = pascua - 3 then return true; end if;              -- Jueves Santo
  if d = pascua - 2 then return true; end if;              -- Viernes Santo
  if d = mv_a_lunes(pascua + 39) then return true; end if; -- Ascensión
  if d = mv_a_lunes(pascua + 60) then return true; end if; -- Corpus Christi
  if d = mv_a_lunes(pascua + 68) then return true; end if; -- Sagrado Corazón

  return false;
end;
$$;

-- ------------------------------------------------------------
-- 3) Proceso diario: generar rutas y borrar las no iniciadas de días pasados.
--    SECURITY DEFINER para que pueda escribir aunque corra por cron.
-- ------------------------------------------------------------
create or replace function generar_rodamiento_diario(p_dias int default 7)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hoy   date := current_date;
  v_hasta date := current_date + greatest(p_dias, 0);
  r record;
  v_veh_excluir boolean; v_veh_placa text; v_veh_idrow uuid;
  v_rod_auto boolean; v_dias_json jsonb; v_trab_fest_cli boolean;
  v_dias int[]; v_tiene_patron boolean; v_trabaja_festivos boolean;
  v_dia date; v_dow int; v_ini date; v_fin date;
  v_origen text; v_destino text; v_ruta text; v_placa text;
  v_cond jsonb; v_cond_id uuid; v_cond_nombre text; v_empresa_cliente text; v_veh_id uuid;
  v_creadas int := 0;
begin
  -- (A) BORRAR rutas AUTOMÁTICAS de días pasados que nunca se iniciaron.
  --     (estado "programado" y sin hora de inicio = ese día no se hizo).
  delete from rodamiento
  where coalesce(auto, false) = true
    and fecha < v_hoy
    and coalesce(estado, 'programado') = 'programado'
    and coalesce(nullif(trim(hora_inicio), ''), null) is null;

  -- (B) GENERAR rutas de los FUEC vigentes dentro de la ventana [hoy, hoy+p_dias].
  for r in
    select * from fuec f
    where f.vigencia_inicio is not null and f.vigencia_fin is not null
      and f.vigencia_fin >= v_hoy and f.vigencia_inicio <= v_hasta
      and coalesce(f.estado, 'activo') not in ('anulado', 'cancelado', 'inactivo')
  loop
    -- Vehículo (excluido → se salta)
    v_veh_excluir := false; v_veh_placa := null; v_veh_idrow := null;
    if r.vehiculo_id is not null then
      select coalesce(excluir_rodamiento_auto, false), placa, id
        into v_veh_excluir, v_veh_placa, v_veh_idrow
        from vehiculos where id = r.vehiculo_id;
    end if;
    if coalesce(v_veh_excluir, false) then continue; end if;

    -- Contrato del cliente (patrón de días)
    v_rod_auto := false; v_dias_json := null; v_trab_fest_cli := false;
    if r.cliente_id is not null then
      select coalesce(rodamiento_auto, false), dias_operacion, coalesce(trabaja_festivos, false)
        into v_rod_auto, v_dias_json, v_trab_fest_cli
        from clientes_maestros where id = r.cliente_id;
    end if;

    v_dias := null;
    if v_dias_json is not null then
      select array_agg((value)::int) into v_dias
        from jsonb_array_elements_text(v_dias_json) as t(value);
    end if;

    v_tiene_patron := v_rod_auto and v_dias is not null and coalesce(array_length(v_dias, 1), 0) > 0;
    if v_tiene_patron then
      v_trabaja_festivos := v_trab_fest_cli;
    else
      v_dias := array[0,1,2,3,4,5,6];     -- sin patrón → todos los días
      v_trabaja_festivos := true;
    end if;

    -- Datos para la ruta
    v_origen  := coalesce(r.itinerarios->0->>'ciudad_origen', '');
    v_destino := coalesce(r.itinerarios->0->>'ciudad_destino', '');
    if v_origen <> '' and v_destino <> '' then
      v_ruta := v_origen || ' - ' || v_destino;
    else
      v_ruta := coalesce(r.origen_destino, '');
    end if;
    v_placa := coalesce(nullif(r.placa, ''), v_veh_placa, '');
    v_cond := coalesce(r.conductores->0, '{}'::jsonb);
    v_cond_id := case when (v_cond->>'id') ~ '^[0-9a-fA-F-]{36}$' then (v_cond->>'id')::uuid else null end;
    v_cond_nombre := coalesce(v_cond->>'nombre', '');
    v_empresa_cliente := coalesce(r.contratante_nombre, '');
    v_veh_id := coalesce(r.vehiculo_id, v_veh_idrow);

    -- Rango dentro de la vigencia y de la ventana
    v_ini := greatest(v_hoy, r.vigencia_inicio);
    v_fin := least(v_hasta, r.vigencia_fin);

    v_dia := v_ini;
    while v_dia <= v_fin loop
      v_dow := extract(dow from v_dia)::int;
      if (v_dow = any(v_dias))
         and (v_trabaja_festivos or not mv_es_festivo_co(v_dia))
         and not exists (select 1 from rodamiento rd where rd.fuec_id = r.id and rd.fecha = v_dia)
      then
        insert into rodamiento
          (empresa_id, fecha, placa, vehiculo_id, conductor_id, conductor_nombre,
           ruta, origen, destino, empresa_cliente, descripcion, tipo, estado, fuec_id, auto)
        values
          (r.empresa_id, v_dia, v_placa, v_veh_id, v_cond_id, v_cond_nombre,
           v_ruta, v_origen, v_destino, v_empresa_cliente, '', 'fijo', 'programado', r.id, true);
        v_creadas := v_creadas + 1;
      end if;
      v_dia := v_dia + 1;
    end loop;
  end loop;

  return v_creadas;
end;
$$;

-- ------------------------------------------------------------
-- 4) Programar el proceso TODOS LOS DÍAS con pg_cron.
--    Corre a las 05:10 UTC = 00:10 hora de Colombia (recién pasada la medianoche):
--    así borra las no iniciadas del día que terminó y sube las del nuevo día.
-- ------------------------------------------------------------
create extension if not exists pg_cron;

-- Quita el trabajo anterior si ya existía (para no duplicarlo).
do $$
begin
  perform cron.unschedule('movtek_rodamiento_diario');
exception when others then null;
end $$;

select cron.schedule(
  'movtek_rodamiento_diario',
  '10 5 * * *',
  $$ select generar_rodamiento_diario(7); $$
);

-- ------------------------------------------------------------
-- 5) Córrelo UNA vez ahora mismo para dejar el plan al día.
-- ------------------------------------------------------------
select generar_rodamiento_diario(7) as rutas_creadas_ahora;

-- ------------------------------------------------------------
--  (Opcional) Ver el trabajo programado y su última corrida:
--    select jobid, jobname, schedule, active from cron.job;
--    select * from cron.job_run_details order by start_time desc limit 5;
--  (Opcional) Desactivar el proceso diario más adelante:
--    select cron.unschedule('movtek_rodamiento_diario');
-- ============================================================
