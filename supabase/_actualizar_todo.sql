-- ============================================================
--  ACTUALIZAR TODO (dejar la base al día con la app)
--  Seguro de ejecutar varias veces. Corre TODO de una vez:
--  Supabase → SQL Editor → New query → pega todo → Run.
--  NO incluye el aislamiento por empresa (RLS); ese va aparte.
-- ============================================================

-- ---------- Login con correo o nombre de usuario ----------
alter table usuarios add column if not exists username text;
alter table usuarios add column if not exists telefono text;

-- ---------- Clientes maestros: vehículos asociados ----------
-- 'todos' = todo el parque automotor; 'seleccion' = solo los ids en vehiculos_ids.
alter table clientes_maestros add column if not exists vehiculos_scope text default 'todos';
alter table clientes_maestros add column if not exists vehiculos_ids jsonb default '[]'::jsonb;

-- ---------- Plan de mantenimiento: mantenimientos por hacer + caso ----------
alter table mantenimiento_plan add column if not exists tipo text;              -- Preventivo | Correctivo
alter table mantenimiento_plan add column if not exists fecha_programada date;
alter table mantenimiento_plan add column if not exists descripcion text;
alter table mantenimiento_plan add column if not exists responsable text;
alter table mantenimiento_plan add column if not exists estado_caso text default 'abierto'; -- abierto | cerrado
alter table mantenimiento_plan add column if not exists resultado text;         -- realizado | no_realizado | aplazado
alter table mantenimiento_plan add column if not exists motivo text;
alter table mantenimiento_plan add column if not exists fecha_ejecucion date;
alter table mantenimiento_plan add column if not exists respuestas jsonb default '{}'::jsonb;
alter table mantenimiento_plan add column if not exists evidencias jsonb default '[]'::jsonb;
-- Preguntas del formulario de mantenimiento (editables por empresa)
alter table empresas add column if not exists mant_preguntas jsonb default '[]'::jsonb;
alter table empresas add column if not exists mant_tipos jsonb default '[]'::jsonb;

-- ---------- Hoja de vida del vehículo: documentos + aprobación + bitácora ----------
create table if not exists vehiculo_documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid,
  vehiculo_id uuid,
  placa text,
  tipo text,                 -- tarjeta_propiedad | tarjeta_operacion | soat | tecnomecanica | poliza | foto
  archivo_url text,
  formato text,              -- pdf | img
  vence date,
  estado text default 'pendiente',   -- pendiente | aprobado | rechazado
  motivo_rechazo text,
  vigente boolean default false,     -- true = es el vigente en la hoja de vida (uno por tipo)
  subido_por text,
  subido_rol text,
  revisado_por text,
  fecha_revision timestamptz,
  created_at timestamptz default now()
);
create index if not exists idx_vehdoc_emp on vehiculo_documentos (empresa_id);
create index if not exists idx_vehdoc_veh on vehiculo_documentos (vehiculo_id);
alter table vehiculo_documentos enable row level security;
-- Política base (permisiva). El aislamiento real por empresa lo aplica rls_aislar_empresas.sql.
drop policy if exists "dev_vehiculo_documentos_all" on vehiculo_documentos;
create policy "dev_vehiculo_documentos_all" on vehiculo_documentos for all to authenticated using (true) with check (true);

-- ---------- Permisos de módulos por rol, POR EMPRESA ----------
-- { "propietario": ["/fuec","/vehiculos"], "operativo": [...], ... }
alter table empresas add column if not exists modulos_rol jsonb default '{}'::jsonb;

-- ---------- Clientes maestros: contrato con vigencia ----------
-- 'si' => tiene fechas; sirve para avisar en el FUEC cuando falte un mes para vencer.
alter table clientes_maestros add column if not exists tiene_contrato text default 'no';
alter table clientes_maestros add column if not exists contrato_fecha_inicio date;
alter table clientes_maestros add column if not exists contrato_fecha_fin date;

create or replace function email_por_identificador(p_identificador text)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := trim(p_identificador); v_email text;
begin
  if v_id is null or v_id = '' then return null; end if;
  if position('@' in v_id) > 0 then return v_id; end if;
  select email into v_email from usuarios
  where lower(username) = lower(v_id) and coalesce(estado,'activo') <> 'inactivo'
  order by created_at asc nulls last limit 1;
  return v_email;
end; $$;
grant execute on function email_por_identificador(text) to anon, authenticated;

-- ---------- Verificación de FUEC por QR (no expone todos) ----------
create or replace function verificar_fuec(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_f fuec; v_e empresas;
begin
  select * into v_f from fuec where id = p_id;
  if not found then return null; end if;
  select * into v_e from empresas where id = v_f.empresa_id;
  return jsonb_build_object('fuec', to_jsonb(v_f), 'empresa', to_jsonb(v_e));
end; $$;
grant execute on function verificar_fuec(uuid) to anon, authenticated;
drop policy if exists "public_fuec_select" on fuec;

-- ---------- Cobros (mensualidad por vehículo) ----------
alter table vehiculos add column if not exists valor_cobro numeric;
alter table empresas  add column if not exists cobros_ultimo_periodo text;

create table if not exists cobros (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid references empresas(id) on delete cascade,
  vehiculo_id uuid references vehiculos(id) on delete cascade,
  placa text,
  propietario_id uuid references propietarios(id) on delete set null,
  tenedor_id uuid references propietarios(id) on delete set null,
  periodo text, concepto text default 'Mensualidad', monto numeric default 0,
  estado text default 'pendiente', fecha_pago date, metodo text, nota text,
  created_at timestamptz default now()
);
create index if not exists idx_cobros_empresa on cobros (empresa_id);
create index if not exists idx_cobros_periodo on cobros (periodo);
create index if not exists idx_cobros_vehiculo on cobros (vehiculo_id);
create unique index if not exists uq_cobros_vehiculo_periodo on cobros (vehiculo_id, periodo);
alter table cobros enable row level security;
drop policy if exists "dev_cobros_all" on cobros;
create policy "dev_cobros_all" on cobros for all to authenticated using (true) with check (true);

-- ---------- Bloqueo de FUEC por mora ----------
alter table empresas  add column if not exists fuec_bloqueo_modo text default 'off';
alter table vehiculos add column if not exists bloquear_fuec_mora boolean default false;

-- ---------- Columnas que usa el Plan de rodamiento ----------
alter table rodamiento add column if not exists estado text default 'programado';
alter table rodamiento add column if not exists motivo_cancelacion text;
alter table rodamiento add column if not exists hora_final text;
alter table rodamiento add column if not exists tiempo text;
alter table rodamiento add column if not exists ruta_id uuid;
alter table rodamiento add column if not exists ruta text;
alter table rodamiento add column if not exists origen text;
alter table rodamiento add column if not exists destino text;
alter table rodamiento add column if not exists empresa_cliente text;
alter table rodamiento add column if not exists descripcion text;
alter table rodamiento add column if not exists clase text;
alter table rodamiento add column if not exists conductor_nombre text;
alter table rodamiento add column if not exists novedad text;
alter table rodamiento add column if not exists hora_inicio text;
update rodamiento set estado = 'programado' where estado is null;
-- Rutas maestras: tipo (fija/ocasional) y hora fija.
alter table rutas_maestras add column if not exists tipo text default 'ocasional';
alter table rutas_maestras add column if not exists hora_inicial text;
alter table rutas_maestras add column if not exists hora_final text;

-- ---------- Índice del nombre de usuario (NO único) ----------
-- El nombre de usuario puede repetirse entre las fichas de la MISMA persona (cuando está en
-- varias empresas con el mismo correo). La app valida que no lo use OTRA persona.
drop index if exists uq_usuarios_username;
create index if not exists idx_usuarios_username on usuarios (lower(username)) where username is not null and username <> '';

-- Multi-empresa: el correo es único POR EMPRESA (no entre empresas). Así la misma persona
-- (conductor/propietario) puede tener acceso en varias empresas con el mismo correo.
drop index if exists uq_usuarios_email;
create unique index if not exists uq_usuarios_email_empresa on usuarios (empresa_id, lower(email)) where email is not null and email <> '';

-- ---------- Registro de propietario: crea el usuario y SINCRONIZA su ficha ----------
-- Si el propietario se registra/actualiza con nombre, teléfono, dirección o correo distintos,
-- la ficha del sistema se actualiza también.
create or replace function public.registrar_usuario_propietario(
  doc text, p_nombre text, p_tel text, p_dir text, p_email text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  prop propietarios%rowtype;
  uid uuid;
  v_actual text;
begin
  select * into prop from propietarios where documento = doc limit 1;
  if not found then
    return json_build_object('ok', false, 'motivo', 'no-propietario');
  end if;
  v_actual := trim(coalesce(prop.nombres,'') || ' ' || coalesce(prop.apellidos,''));
  update propietarios set
    celular   = coalesce(nullif(p_tel,''),  celular),
    direccion = coalesce(nullif(p_dir,''),  direccion),
    correo    = coalesce(nullif(p_email,''),correo),
    compania  = case when coalesce(tipo_persona,'')='juridica'  and nullif(p_nombre,'') is not null then p_nombre else compania end,
    nombres   = case when coalesce(tipo_persona,'')<>'juridica' and nullif(p_nombre,'') is not null and p_nombre <> v_actual then p_nombre else nombres end,
    apellidos = case when coalesce(tipo_persona,'')<>'juridica' and nullif(p_nombre,'') is not null and p_nombre <> v_actual then '' else apellidos end
  where id = prop.id;
  select id into uid from usuarios where propietario_id = prop.id limit 1;
  if uid is null then
    insert into usuarios (empresa_id, nombre, email, rol, propietario_id, estado)
    values (prop.empresa_id, coalesce(nullif(p_nombre,''), v_actual, prop.compania), p_email, 'propietario', prop.id, 'activo')
    returning id into uid;
  else
    update usuarios set email = p_email, nombre = coalesce(nullif(p_nombre,''), nombre) where id = uid;
  end if;
  return json_build_object('ok', true, 'usuario_id', uid, 'empresa_id', prop.empresa_id, 'propietario_id', prop.id);
end;
$$;
grant execute on function public.registrar_usuario_propietario(text, text, text, text, text) to anon, authenticated;

-- ---------- Segundo nombre y segundo apellido (opcionales) ----------
alter table conductores  add column if not exists segundo_nombre text;
alter table conductores  add column if not exists segundo_apellido text;
alter table propietarios add column if not exists segundo_nombre text;
alter table propietarios add column if not exists segundo_apellido text;
