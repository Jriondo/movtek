-- ============================================================
--  LAS RUTAS DE LOS FUEC YA NO SE BORRAN (aunque no se hayan hecho)
--  ------------------------------------------------------------
--  Antes, el proceso automático diario borraba las rutas de días
--  pasados que nunca se iniciaron. Esto redefine ese proceso para
--  CONSERVAR esas rutas (quedan como historial del plan de
--  rodamiento). La generación de rutas nuevas sigue igual y no crea
--  duplicados (controla por fuec_id + fecha).
--
--  CÓMO CORRERLO:
--    Supabase → SQL Editor → New query → pega TODO → Run.
--  Es seguro correrlo varias veces. No borra nada por sí solo.
-- ============================================================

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
  -- (A) Las rutas de los FUEC NO se borran, aunque no se hayan realizado.
  --     (Se quitó el borrado de las automáticas pasadas sin iniciar, para
  --      conservarlas como historial del plan de rodamiento.)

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

-- Listo. El cron diario ya llama a esta función por su nombre, así que no hay
-- que reprogramar nada. Desde ahora, las rutas de los FUEC se conservan aunque
-- no se hayan realizado.
