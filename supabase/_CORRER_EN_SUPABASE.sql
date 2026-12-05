-- ================================================================================
--  MOVTEK · CORRER TODO EN SUPABASE (un solo paso)
--  --------------------------------------------------------------------------------
--  Supabase  →  SQL Editor  →  New query  →  pega TODO este archivo  →  Run.
--  Es SEGURO correrlo varias veces (idempotente): no borra datos.
--
--  Incluye, en el orden correcto:
--    1) Columnas/tablas nuevas que usa la app (documentos, mantenimiento,
--       contratos, cobros, rodamiento, etc.)
--    2) AISLAMIENTO POR EMPRESA (RLS): cada usuario solo ve los datos de SU
--       empresa; la misma persona puede estar en varias empresas sin mezclarse.
--       El superadministrador (Movtek) sigue viendo todo.
--    3) Autoregistro de conductor desde la app, por empresa.
--
--  ⚠️ Antes de correr el paso 2, revisa que NO haya correos repetidos DENTRO de
--     una misma empresa. Si al correr falla por un índice único de correo, busca
--     el repetido con:
--        select empresa_id, lower(email), count(*) from usuarios
--        group by empresa_id, lower(email) having count(*) > 1;
--     Borra el usuario sobrante y vuelve a correr.
-- ================================================================================


-- ================================================================================
--  PARTE 1 · COLUMNAS Y TABLAS NUEVAS
-- ================================================================================

-- ---------- Login con correo o nombre de usuario ----------
alter table usuarios add column if not exists username text;
alter table usuarios add column if not exists telefono text;
-- Cédula del usuario: llave que lo enlaza con sus fichas de propietario y/o conductor.
alter table usuarios add column if not exists documento text;
alter table usuarios add column if not exists conductor_id uuid;

-- ---------- Clientes maestros: vehículos asociados ----------
alter table clientes_maestros add column if not exists vehiculos_scope text default 'todos';
alter table clientes_maestros add column if not exists vehiculos_ids jsonb default '[]'::jsonb;

-- ---------- Plan de mantenimiento ----------
alter table mantenimiento_plan add column if not exists tipo text;
alter table mantenimiento_plan add column if not exists fecha_programada date;
alter table mantenimiento_plan add column if not exists descripcion text;
alter table mantenimiento_plan add column if not exists responsable text;
alter table mantenimiento_plan add column if not exists estado_caso text default 'abierto';
alter table mantenimiento_plan add column if not exists resultado text;
alter table mantenimiento_plan add column if not exists motivo text;
alter table mantenimiento_plan add column if not exists fecha_ejecucion date;
alter table mantenimiento_plan add column if not exists respuestas jsonb default '{}'::jsonb;
alter table mantenimiento_plan add column if not exists evidencias jsonb default '[]'::jsonb;
-- Historial de aplazamientos: guarda cada fecha anterior y su motivo cuando se reprograma.
alter table mantenimiento_plan add column if not exists historial_aplazos jsonb default '[]'::jsonb;
alter table empresas add column if not exists mant_preguntas jsonb default '[]'::jsonb;
alter table empresas add column if not exists mant_tipos jsonb default '[]'::jsonb;

-- ---------- Hoja de vida del vehículo: documentos + aprobación + bitácora ----------
create table if not exists vehiculo_documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid,
  vehiculo_id uuid,
  placa text,
  tipo text,
  archivo_url text,
  formato text,
  vence date,
  estado text default 'pendiente',
  motivo_rechazo text,
  vigente boolean default false,
  subido_por text,
  subido_rol text,
  revisado_por text,
  fecha_revision timestamptz,
  created_at timestamptz default now()
);
create index if not exists idx_vehdoc_emp on vehiculo_documentos (empresa_id);
create index if not exists idx_vehdoc_veh on vehiculo_documentos (vehiculo_id);
alter table vehiculo_documentos enable row level security;
drop policy if exists "dev_vehiculo_documentos_all" on vehiculo_documentos;
create policy "dev_vehiculo_documentos_all" on vehiculo_documentos for all to authenticated using (true) with check (true);

-- ---------- Permisos de módulos por rol, POR EMPRESA ----------
alter table empresas add column if not exists modulos_rol jsonb default '{}'::jsonb;

-- ---------- Clientes maestros: contrato con vigencia ----------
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
  where lower(username) = lower(v_id)
    and coalesce(estado,'activo') <> 'inactivo'
    and coalesce(rol,'') <> 'admin'   -- el SUPERADMIN entra SOLO por correo (su usuario no resuelve logins)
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

-- ---------- Directorio público de empresas (movtek.co sin sesión) ----------
-- Devuelve SOLO los datos de marca de las empresas con enlace (slug), para la
-- página principal y el directorio. No depende de RLS (SECURITY DEFINER).
create or replace function empresas_directorio()
returns table (id uuid, nombre text, slug text, logo_url text, color_primario text)
language sql security definer set search_path = public as $$
  select id, nombre, slug, logo_url, color_primario
  from empresas
  where slug is not null and slug <> ''
    and lower(coalesce(nombre, '')) <> 'movtek'
  order by nombre
$$;
grant execute on function empresas_directorio() to anon, authenticated;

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

-- ---------- Columnas que usa el Plan de rodamiento / Ficha de mantenimiento ----------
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
alter table rutas_maestras add column if not exists tipo text default 'ocasional';
alter table rutas_maestras add column if not exists hora_inicial text;
alter table rutas_maestras add column if not exists hora_final text;

-- ---------- Índices de usuario ----------
drop index if exists uq_usuarios_username;
create index if not exists idx_usuarios_username on usuarios (lower(username)) where username is not null and username <> '';
-- El correo es único POR EMPRESA (no entre empresas): la misma persona puede estar en varias.
drop index if exists uq_usuarios_email;
create unique index if not exists uq_usuarios_email_empresa on usuarios (empresa_id, lower(email)) where email is not null and email <> '';

-- ---------- Registro de propietario (crea usuario y sincroniza ficha) ----------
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


-- ================================================================================
--  PARTE 2 · AISLAMIENTO POR EMPRESA (RLS)
--  Cada usuario ve solo SU empresa. El admin (Movtek) ve todo.
-- ================================================================================

create or replace function mv_email() returns text
  language sql stable security definer set search_path = public as $$
  select lower(coalesce(auth.email(), auth.jwt() ->> 'email', ''));
$$;

create or replace function mv_es_admin() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios where lower(email) = mv_email() and rol = 'admin' and coalesce(estado,'activo') <> 'inactivo');
$$;

create or replace function mv_empresa() returns uuid
  language sql stable security definer set search_path = public as $$
  select empresa_id from usuarios
  where lower(email) = mv_email() and coalesce(estado,'activo') <> 'inactivo'
  order by (case rol when 'admin' then 6 when 'admin_empresa' then 5 when 'operativo' then 4
                     when 'mantenimiento' then 3 when 'propietario' then 2 else 1 end) desc,
           created_at asc nulls last
  limit 1;
$$;

-- MULTI-EMPRESA: ¿el usuario pertenece a ESTA empresa? (cualquiera de las suyas)
create or replace function mv_pertenece(e uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from usuarios
    where lower(email) = mv_email() and empresa_id = e and coalesce(estado,'activo') <> 'inactivo'
  );
$$;

grant execute on function mv_email(), mv_es_admin(), mv_empresa(), mv_pertenece(uuid) to authenticated;

-- Política por empresa para cada tabla con empresa_id
do $$
declare
  t text;
  tablas text[] := array[
    'clientes_maestros','conductores','propietarios','empresas_transportadoras',
    'vehiculos','fuec','preoperacionales','rodamiento','rutas_maestras',
    'mantenimiento_plan','mantenimiento_registro','cobros','vehiculo_documentos'
  ];
begin
  foreach t in array tablas loop
    if to_regclass(t) is not null then
      execute format('alter table %I enable row level security', t);
      execute format('drop policy if exists "dev_%s_all" on %I', t, t);
      execute format('drop policy if exists "rls_%s" on %I', t, t);
      execute format($f$create policy "rls_%s" on %I for all to authenticated
        using ( mv_es_admin() or mv_pertenece(empresa_id) )
        with check ( mv_es_admin() or mv_pertenece(empresa_id) )$f$, t, t);
    end if;
  end loop;
end $$;

-- usuarios: su empresa + su propia ficha (para iniciar sesión)
alter table usuarios enable row level security;
drop policy if exists "dev_usuarios_all" on usuarios;
drop policy if exists "rls_usuarios" on usuarios;
create policy "rls_usuarios" on usuarios for all to authenticated
  using ( mv_es_admin() or mv_pertenece(empresa_id) or lower(email) = mv_email() )
  with check ( mv_es_admin() or mv_pertenece(empresa_id) );

-- empresas: cada quien la suya; solo el admin crea/edita
alter table empresas enable row level security;
drop policy if exists "dev_empresas_all" on empresas;
drop policy if exists "rls_empresas" on empresas;
create policy "rls_empresas" on empresas for all to authenticated
  using ( mv_es_admin() or mv_pertenece(id) )
  with check ( mv_es_admin() );


-- ================================================================================
--  PARTE 3 · AUTOREGISTRO DE CONDUCTOR DESDE LA APP (por empresa)
-- ================================================================================

create or replace function public.registrar_conductor_auto(
  p_empresa_id uuid,
  p_documento  text,
  p_email      text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  c          conductores%rowtype;
  tiene_veh  boolean := false;
  uid        uuid;
  v_nombre   text;
begin
  select * into c
  from conductores
  where empresa_id = p_empresa_id
    and trim(coalesce(documento,'')) = trim(coalesce(p_documento,''))
  limit 1;

  if c.id is null then
    return json_build_object('ok', false, 'motivo', 'no-ficha');
  end if;

  select exists (
    select 1
    from vehiculos v,
         jsonb_array_elements(coalesce(v.conductores_asignados, '[]'::jsonb)) e
    where v.empresa_id = p_empresa_id
      and coalesce(v.estado, 'activo') = 'activo'
      and (e->>'id') = c.id::text
  ) into tiene_veh;

  if not tiene_veh then
    return json_build_object('ok', false, 'motivo', 'sin-vehiculo');
  end if;

  v_nombre := trim(coalesce(c.nombres,'') || ' ' || coalesce(c.apellidos,''));

  -- Multi-empresa: se busca el usuario por correo SOLO dentro de ESTA empresa.
  select id into uid from usuarios
    where lower(trim(email)) = lower(trim(p_email)) and empresa_id = p_empresa_id
    limit 1;
  if uid is null then
    insert into usuarios (empresa_id, nombre, email, rol, conductor_id, estado)
    values (p_empresa_id, v_nombre, p_email, 'conductor', c.id, 'activo')
    returning id into uid;
  else
    update usuarios
      set rol = 'conductor', conductor_id = c.id, empresa_id = p_empresa_id, estado = 'activo'
      where id = uid;
  end if;

  if coalesce(trim(c.correo), '') = '' then
    update conductores set correo = p_email where id = c.id;
  end if;

  return json_build_object('ok', true, 'correo', coalesce(nullif(trim(p_email),''), c.correo), 'nombre', v_nombre);
end;
$$;

grant execute on function public.registrar_conductor_auto(uuid, text, text) to anon, authenticated;

-- ================================================================================
--  CONTENIDO EDITABLE DEL SITIO (lo maneja el superadministrador desde la web)
--  --------------------------------------------------------------------------------
--  Permite cambiar textos, datos de contacto, imágenes, videos y documentos de la
--  página principal y de cada empresa SIN tocar el código.
--    · site_content -> textos y datos (hero, contacto, descripción, etc.)
--    · site_media   -> imágenes / videos / documentos subidos
--  Lectura pública (para que la página los muestre a cualquier visitante) y
--  escritura solo para usuarios conectados (la app exige que sea superadmin).
-- ================================================================================
create table if not exists site_content (
  id uuid primary key default gen_random_uuid(),
  clave text not null,
  empresa_id uuid,
  valor jsonb default '{}'::jsonb,
  updated_at timestamptz default now()
);
-- empresa_id nulo = contenido de la página principal (landing).
create unique index if not exists uq_site_content on site_content (clave, coalesce(empresa_id::text, ''));
alter table site_content enable row level security;
drop policy if exists "site_content_read" on site_content;
create policy "site_content_read" on site_content for select to anon, authenticated using (true);
drop policy if exists "site_content_write" on site_content;
create policy "site_content_write" on site_content for all to authenticated using (true) with check (true);

create table if not exists site_media (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid,
  seccion text default 'galeria',   -- galeria | documento
  tipo text default 'imagen',       -- imagen | video | documento
  url text not null,
  titulo text default '',
  orden int default 0,
  created_at timestamptz default now()
);
create index if not exists idx_site_media_emp on site_media (empresa_id);
alter table site_media enable row level security;
drop policy if exists "site_media_read" on site_media;
create policy "site_media_read" on site_media for select to anon, authenticated using (true);
drop policy if exists "site_media_write" on site_media;
create policy "site_media_write" on site_media for all to authenticated using (true) with check (true);

-- ================================================================================
--  AVISOS / ANUNCIOS (banner para todos los usuarios, con fecha de vencimiento)
--  --------------------------------------------------------------------------------
--  Un mensaje que aparece dentro de la plataforma y la app (ej. una capacitación)
--  hasta la fecha que se indique. Lo crean el superadmin, el admin de empresa y el
--  operativo. empresa_id nulo = aviso para TODAS las empresas (solo superadmin).
-- ================================================================================
create table if not exists avisos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid,
  titulo text not null,
  cuerpo text default '',
  enlace text default '',
  publico text default 'todos',   -- todos | oficina | conductores | propietarios | mantenimiento
  nivel text default 'normal',    -- normal | urgente
  hasta date,                     -- se muestra hasta esta fecha (inclusive); nulo = sin vencimiento
  activo boolean default true,
  creado_por text default '',
  created_at timestamptz default now()
);
create index if not exists idx_avisos_emp on avisos (empresa_id);
-- Hora opcional de fin del aviso (HH:MM). Vacío = vence al final del día.
alter table avisos add column if not exists hasta_hora text;
alter table avisos enable row level security;
drop policy if exists "avisos_read" on avisos;
create policy "avisos_read" on avisos for select to anon, authenticated using (true);
drop policy if exists "avisos_write" on avisos;
create policy "avisos_write" on avisos for all to authenticated using (true) with check (true);

-- ================================================================================
--  COTIZACIONES (propuestas comerciales de Movtek)
--  --------------------------------------------------------------------------------
--  Solo el superadministrador (Movtek). Guarda a quién va dirigida la propuesta, el
--  valor de la plataforma (distinto por empresa), el costo de parametrización (pago
--  único) y qué incluye. Desde el módulo se genera el brochure/propuesta en PDF o web.
-- ================================================================================
create table if not exists cotizaciones (
  id uuid primary key default gen_random_uuid(),
  dirigido_a text not null,
  contacto text default '',
  ciudad text default '',
  valor numeric default 0,            -- valor de la plataforma
  periodicidad text default 'mensual',-- mensual | anual | unico | por_vehiculo
  parametrizacion numeric default 0,  -- costo de parametrización (pago único)
  incluye text default '',            -- qué incluye (un ítem por línea)
  notas text default '',
  vigencia date,                      -- válida hasta
  creado_por text default '',
  created_at timestamptz default now()
);
alter table cotizaciones enable row level security;
drop policy if exists "cotizaciones_all" on cotizaciones;
create policy "cotizaciones_all" on cotizaciones for all to authenticated using (true) with check (true);

-- Ver UNA cotización por su enlace, sin sesión (para enviar el brochure a un cliente).
create or replace function cotizacion_publica(p_id uuid)
returns setof cotizaciones
language sql security definer set search_path = public as $$
  select * from cotizaciones where id = p_id limit 1;
$$;
grant execute on function cotizacion_publica(uuid) to anon, authenticated;

-- ================================================================================
--  FIN. Después de correr: prueba entrar como superadministrador, como admin de
--  empresa, como propietario y como conductor, y confirma que cada uno ve SUS datos.
-- ================================================================================
