-- ============================================================
--  CREA LA EMPRESA TRANSPORTADORA "PROPIA" DE CADA EMPRESA
--
--  Cada empresa tuya (las que tienen subdominio / enlace = slug) tendrá,
--  dentro de su módulo "Empresas transportadoras", un registro con ella
--  misma como transportadora. Ahí es donde se vinculan la mayoría de sus
--  vehículos.
--
--  Esto hace DOS cosas:
--   1) Crea la transportadora propia de TODAS las empresas que ya existen.
--   2) Deja un automatismo para que las empresas NUEVAS la tengan sola.
--
--  Es seguro: no duplica (si ya existe una con ese NIT o ese nombre, la deja).
--  Supabase -> SQL Editor -> New query -> pegar TODO -> RUN.
-- ============================================================

-- ---------- 1) Empresas que YA existen (una vez) ----------
insert into empresas_transportadoras
  (empresa_id, tipo_identificacion, documento, tipo_persona, compania,
   correo, direccion, resolucion, estado)
select
  e.id,
  'NIT',
  e.nit,
  'juridica',
  upper(coalesce(nullif(trim(e.razon_social), ''), e.nombre)),
  e.email,
  e.direccion,
  e.resolucion,
  'activo'
from empresas e
where e.slug is not null
  and not exists (
    select 1 from empresas_transportadoras t
    where t.empresa_id = e.id
      and (
        (e.nit is not null and e.nit <> '' and t.documento = e.nit)
        or upper(coalesce(t.compania, '')) = upper(coalesce(nullif(trim(e.razon_social), ''), e.nombre))
      )
  );

-- ---------- 2) Automatismo para empresas NUEVAS ----------
create or replace function crear_transportadora_propia()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.slug is not null and new.slug <> '' and not exists (
       select 1 from empresas_transportadoras t where t.empresa_id = new.id
     ) then
    insert into empresas_transportadoras
      (empresa_id, tipo_identificacion, documento, tipo_persona, compania,
       correo, direccion, resolucion, estado)
    values
      (new.id, 'NIT', new.nit, 'juridica',
       upper(coalesce(nullif(trim(new.razon_social), ''), new.nombre)),
       new.email, new.direccion, new.resolucion, 'activo');
  end if;
  return new;
end $$;

drop trigger if exists trg_crear_transportadora_propia on empresas;
create trigger trg_crear_transportadora_propia
after insert or update of slug on empresas
for each row execute function crear_transportadora_propia();

-- Listo. Entra a cada empresa y verás su transportadora propia ya creada.
