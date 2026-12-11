-- ============================================================
--  ENDURECIMIENTO DE SEGURIDAD  —  ⚠️ LÉEME ANTES DE CORRER
-- ------------------------------------------------------------
--  Qué agrega (sin cambiar el aislamiento entre empresas que ya tienes):
--
--   1) PERMISOS POR ROL EN LA BASE DE DATOS
--      Hoy la base solo revisa "¿pertenece a la empresa?". Esto agrega
--      "¿su ROL puede ESCRIBIR en esta tabla?". La LECTURA sigue igual
--      (cualquier usuario de la empresa ve lo de su empresa), pero
--      CREAR / EDITAR / BORRAR queda limitado al rol que corresponde.
--
--   2) CIERRA LA "TOMA DE CUENTA" en el auto-registro:
--      el registro público ya NO puede cambiar el correo de un usuario
--      que YA existe (antes un extraño con una cédula podía apropiarse
--      de la cuenta de un propietario).
--
--   3) ÍNDICES para que los chequeos de seguridad sean rápidos.
--
--  REQUISITO: haber corrido antes 'rls_aislar_empresas.sql'
--             (de ahí vienen mv_email(), mv_es_admin(), mv_pertenece()).
--
--  ⚠️ IMPORTANTE:
--   • Córrelo en un momento de poco uso.
--   • Justo después, PRUEBA con la LISTA DE PRUEBAS del final.
--   • Si algo falla, corre el bloque "ROLLBACK" del final (revierte todo
--     a "solo empresa", como estaba).
-- ============================================================

-- ---------- 0) Índices de apoyo (aceleran los chequeos por usuario) ----------
create index if not exists idx_usuarios_email_lower on usuarios (lower(email));
create index if not exists idx_usuarios_empresa     on usuarios (empresa_id);

-- ---------- 1) Rol del usuario actual DENTRO de una empresa dada ----------
-- (multi-empresa: devuelve el rol de MAYOR rango que tenga en ESA empresa)
create or replace function mv_rol_en(e uuid) returns text
  language sql stable security definer set search_path = public as $$
  select rol from usuarios
  where lower(email) = mv_email() and empresa_id = e
    and coalesce(estado,'activo') <> 'inactivo'
  order by (case rol when 'admin' then 7 when 'admin_empresa' then 6 when 'operativo' then 5
                     when 'mantenimiento' then 4 when 'contabilidad' then 3
                     when 'propietario' then 2 else 1 end) desc
  limit 1;
$$;
grant execute on function mv_rol_en(uuid) to authenticated;

-- ---------- 2) Políticas: LEER por empresa + ESCRIBIR por rol ----------
-- Patrón por tabla:
--   · <t>_sel : SELECT  -> cualquier miembro de la empresa (o superadmin)
--   · <t>_wr  : ALL     -> escribir solo si el ROL está permitido
-- (Postgres combina políticas con OR, así que el SELECT queda abierto a la
--  empresa aunque el rol no pueda escribir.)
do $$
declare
  r record;
  -- tabla  ->  roles que PUEDEN ESCRIBIR (además del superadmin 'admin')
  mapa jsonb := jsonb_build_object(
    'clientes_maestros',        jsonb_build_array('admin_empresa','operativo'),
    'conductores',              jsonb_build_array('admin_empresa','operativo'),
    'propietarios',             jsonb_build_array('admin_empresa','operativo'),
    'empresas_transportadoras', jsonb_build_array('admin_empresa','operativo'),
    'rutas_maestras',           jsonb_build_array('admin_empresa','operativo'),
    'vehiculos',                jsonb_build_array('admin_empresa','operativo','mantenimiento'),
    'fuec',                     jsonb_build_array('admin_empresa','operativo','propietario'),
    'cobros',                   jsonb_build_array('admin_empresa','operativo','contabilidad'),
    'mantenimiento_plan',       jsonb_build_array('admin_empresa','operativo','mantenimiento'),
    'mantenimiento_registro',   jsonb_build_array('admin_empresa','operativo','mantenimiento'),
    'preoperacionales',         jsonb_build_array('admin_empresa','operativo','mantenimiento','conductor','propietario'),
    'rodamiento',               jsonb_build_array('admin_empresa','operativo','conductor','propietario'),
    'vehiculo_documentos',      jsonb_build_array('admin_empresa','operativo','mantenimiento','conductor','propietario')
  );
  t text;
  roles text;  -- lista 'a','b','c' para el SQL
begin
  for r in select key as tabla, value as rolesj from jsonb_each(mapa) loop
    t := r.tabla;
    if to_regclass(t) is null then continue; end if;

    -- 'a','b' -> para array[...]::text[]
    select string_agg(quote_literal(x), ',') into roles
    from jsonb_array_elements_text(r.rolesj) as x;

    execute format('alter table %I enable row level security', t);
    -- Quita la política anterior "solo empresa" y las nuevas (para poder recorrer)
    execute format('drop policy if exists "rls_%s" on %I', t, t);
    execute format('drop policy if exists "%s_sel" on %I', t, t);
    execute format('drop policy if exists "%s_wr"  on %I', t, t);

    -- LEER: cualquier miembro de la empresa (o superadmin)
    execute format($f$create policy "%s_sel" on %I for select to authenticated
      using ( (select mv_es_admin()) or mv_pertenece(empresa_id) )$f$, t, t);

    -- ESCRIBIR (insert/update/delete): superadmin, o rol permitido en ESA empresa
    execute format($f$create policy "%s_wr" on %I for all to authenticated
      using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array[%s]::text[]) )
      with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array[%s]::text[]) )$f$,
      t, t, roles, roles);
  end loop;
end $$;

-- ---------- 3) usuarios y empresas: refuerzo ----------
-- usuarios: cada quien su empresa / su propia ficha; escribir solo admin del sistema o admin_empresa/operativo.
alter table usuarios enable row level security;
drop policy if exists "rls_usuarios" on usuarios;
drop policy if exists "usuarios_sel" on usuarios;
drop policy if exists "usuarios_wr"  on usuarios;
create policy "usuarios_sel" on usuarios for select to authenticated
  using ( (select mv_es_admin()) or mv_pertenece(empresa_id) or lower(email) = mv_email() );
create policy "usuarios_wr" on usuarios for all to authenticated
  using ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) )
  with check ( (select mv_es_admin()) or mv_rol_en(empresa_id) = any(array['admin_empresa','operativo']::text[]) );
-- (El auto-registro de conductor/propietario NO se ve afectado: corre como
--  SECURITY DEFINER, por fuera de estas políticas.)

-- empresas: cada quien ve la suya; crear/editar SOLO el superadministrador (igual que antes).
alter table empresas enable row level security;
drop policy if exists "rls_empresas" on empresas;
create policy "rls_empresas" on empresas for all to authenticated
  using ( (select mv_es_admin()) or mv_pertenece(id) )
  with check ( (select mv_es_admin()) );

-- ---------- 4) Cerrar TOMA DE CUENTA en el registro de propietario ----------
-- Antes: el registro público sobreescribía el correo aunque la cuenta ya existiera.
-- Ahora: si el propietario YA tiene correo o YA tiene usuario, NO se cambia el correo.
create or replace function public.registrar_usuario_propietario(
  doc text, p_nombre text, p_tel text, p_dir text, p_email text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  prop propietarios%rowtype;
  uid uuid;
begin
  select * into prop from propietarios where documento = doc limit 1;
  if not found then
    return json_build_object('ok', false, 'motivo', 'no-propietario');
  end if;

  update propietarios set
    celular   = coalesce(nullif(p_tel, ''), celular),
    direccion = coalesce(nullif(p_dir, ''), direccion),
    -- CORREO: solo si estaba vacío (no se puede "pisar" el de un propietario ya registrado)
    correo    = case when coalesce(trim(correo),'') = '' then nullif(trim(p_email), '') else correo end,
    compania  = case when coalesce(tipo_persona,'')='juridica'  and nullif(p_nombre,'') is not null then p_nombre else compania end,
    nombres   = case when coalesce(tipo_persona,'')<>'juridica' and nullif(p_nombre,'') is not null and p_nombre <> trim(coalesce(nombres,'')||' '||coalesce(apellidos,'')) then p_nombre else nombres end,
    apellidos = case when coalesce(tipo_persona,'')<>'juridica' and nullif(p_nombre,'') is not null and p_nombre <> trim(coalesce(nombres,'')||' '||coalesce(apellidos,'')) then '' else apellidos end
  where id = prop.id;

  select id into uid from usuarios where propietario_id = prop.id limit 1;
  if uid is null then
    -- primer registro: se crea el usuario con el correo indicado
    insert into usuarios (empresa_id, nombre, email, rol, propietario_id, estado)
    values (prop.empresa_id,
            coalesce(nullif(p_nombre, ''), trim(coalesce(prop.nombres,'') || ' ' || coalesce(prop.apellidos,'')), prop.compania),
            p_email, 'propietario', prop.id, 'activo')
    returning id into uid;
  else
    -- YA existe usuario: solo se actualiza el nombre si venía vacío; el CORREO NO se toca.
    update usuarios set
      nombre = coalesce(nullif(nombre,''), nullif(p_nombre, ''))
    where id = uid;
  end if;
  return json_build_object('ok', true, 'usuario_id', uid, 'empresa_id', prop.empresa_id, 'propietario_id', prop.id);
end;
$$;
grant execute on function public.registrar_usuario_propietario(text, text, text, text, text) to anon, authenticated;


-- ============================================================
--  LISTA DE PRUEBAS (hazlas apenas corras esto)
-- ------------------------------------------------------------
--  1. SUPERADMIN: entra y confirma que ve TODO y puede crear/editar/borrar.
--  2. ADMIN DE EMPRESA / OPERATIVO: crea y edita un cliente, un vehículo,
--     un conductor, un FUEC. Debe funcionar.
--  3. CONTABILIDAD: puede registrar un cobro. No necesita crear clientes.
--  4. MANTENIMIENTO: marca un vehículo "en taller", crea un mantenimiento,
--     aprueba/rechaza un documento. Debe funcionar.
--  5. CONDUCTOR (APK): hace una preoperacional, sube un documento, y marca
--     el inicio/fin de una ruta (Mis rutas). Debe funcionar.
--  6. PROPIETARIO (APK): sube un documento de su vehículo. Debe funcionar.
--  Si TODO lo anterior funciona, quedaste con permisos por rol en la base.
-- ============================================================


-- ============================================================
--  ROLLBACK  —  si algo se traba, corre SOLO esto para volver a "solo empresa":
-- ============================================================
-- do $$
-- declare t text; tablas text[] := array[
--   'clientes_maestros','conductores','propietarios','empresas_transportadoras',
--   'vehiculos','fuec','preoperacionales','rodamiento','rutas_maestras',
--   'mantenimiento_plan','mantenimiento_registro','cobros','vehiculo_documentos'];
-- begin
--   foreach t in array tablas loop
--     if to_regclass(t) is not null then
--       execute format('drop policy if exists "%s_sel" on %I', t, t);
--       execute format('drop policy if exists "%s_wr"  on %I', t, t);
--       execute format($f$create policy "rls_%s" on %I for all to authenticated
--         using ( mv_es_admin() or mv_pertenece(empresa_id) )
--         with check ( mv_es_admin() or mv_pertenece(empresa_id) )$f$, t, t);
--     end if;
--   end loop;
--   drop policy if exists "usuarios_sel" on usuarios;
--   drop policy if exists "usuarios_wr"  on usuarios;
--   create policy "rls_usuarios" on usuarios for all to authenticated
--     using ( mv_es_admin() or mv_pertenece(empresa_id) or lower(email) = mv_email() )
--     with check ( mv_es_admin() or mv_pertenece(empresa_id) );
-- end $$;
