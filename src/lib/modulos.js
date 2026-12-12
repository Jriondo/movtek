// Módulos que el superadministrador puede activar/desactivar por ROL y por EMPRESA.
// Lo que se cambia en una empresa NO afecta a las demás (se guarda en empresas.modulos_rol).

export const MODULOS_CONFIGURABLES = [
  { to: '/clientes', label: 'Clientes maestros' },
  { to: '/conductores', label: 'Conductores' },
  { to: '/propietarios', label: 'Propietarios' },
  { to: '/transportadoras', label: 'Empresas transp.' },
  { to: '/vehiculos', label: 'Vehículos' },
  { to: '/destinos', label: 'Matriz destinos' },
  { to: '/fuec', label: 'FUEC' },
  { to: '/preoperacionales', label: 'Preoperacionales' },
  { to: '/rodamiento', label: 'Plan de rodamiento' },
  { to: '/mantenimiento', label: 'Ficha de mantenimiento' },
  { to: '/cobros', label: 'Cobros' },
  { to: '/reportes', label: 'Reportes' },
]

export const ROLES_PERMISO = [
  { value: 'admin_empresa', label: 'Administrador de empresa' },
  { value: 'operativo', label: 'Operativo' },
  { value: 'contabilidad', label: 'Contabilidad' },
  { value: 'propietario', label: 'Propietario' },
  { value: 'conductor', label: 'Conductor' },
  { value: 'mantenimiento', label: 'Mantenimiento' },
]

const CONF_SET = new Set(MODULOS_CONFIGURABLES.map((m) => m.to))
export const esConfigurable = (to) => CONF_SET.has(to)

// Módulos que cada rol ve por DEFECTO (según el menú), para los configurables.
const DEFAULTS = {
  admin_empresa: ['/clientes', '/conductores', '/propietarios', '/transportadoras', '/vehiculos', '/destinos', '/fuec', '/preoperacionales', '/rodamiento', '/mantenimiento', '/cobros', '/reportes'],
  operativo: ['/clientes', '/conductores', '/propietarios', '/transportadoras', '/vehiculos', '/destinos', '/fuec', '/preoperacionales', '/rodamiento', '/mantenimiento', '/reportes'],
  contabilidad: ['/cobros'],
  propietario: ['/conductores', '/vehiculos', '/fuec', '/preoperacionales', '/rodamiento', '/cobros'],
  conductor: ['/preoperacionales', '/rodamiento', '/vehiculos', '/reportes'],
  mantenimiento: ['/vehiculos', '/preoperacionales', '/mantenimiento'],
}
export const modulosPorDefecto = (rol) => DEFAULTS[rol] || []

// ¿El módulo (to) está habilitado para ese rol en esa empresa?
// Si la empresa tiene override (modulos_rol[rol]), manda ese; si no, el default del rol.
export function moduloHabilitado(empresa, rol, to) {
  const ov = empresa?.modulos_rol?.[rol]
  const lista = Array.isArray(ov) ? ov : modulosPorDefecto(rol)
  return lista.includes(to)
}

// ¿Habilitado para ALGUNO de estos roles? (unión de permisos).
// Se usa cuando una persona es propietario Y conductor: ve lo que permita cualquiera de los dos.
export function moduloHabilitadoUnion(empresa, roles, to) {
  return (roles || []).some((r) => moduloHabilitado(empresa, r, to))
}
