import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { listCobros, listVehiculos, cobroVencido, propietarioTieneVehiculo, autoGenerarCobrosSiToca } from '../lib/db'
import { esConfigurable, moduloHabilitado } from '../lib/modulos'
import Icon from '../components/Icon'

const MODULOS = [
  { label: 'Clientes maestros', icon: 'clientes', to: '/clientes', desc: 'Consulta y gestión de clientes', roles: ['admin', 'operativo'] },
  { label: 'Conductores', icon: 'conductor', to: '/conductores', desc: 'Empleados y licencias', roles: ['admin', 'operativo', 'propietario'] },
  { label: 'Propietarios', icon: 'propietario', to: '/propietarios', desc: 'Dueños de vehículos', roles: ['admin', 'operativo'] },
  { label: 'Empresas transp.', icon: 'transportadora', to: '/transportadoras', desc: 'Transportadoras vinculadas', roles: ['admin', 'operativo'] },
  { label: 'Vehículos', icon: 'vehiculo', to: '/vehiculos', desc: 'Flota de la empresa', roles: ['admin', 'operativo', 'propietario', 'mantenimiento'] },
  { label: 'Matriz destinos', icon: 'mapa', to: '/destinos', desc: 'Ciudades de Colombia', roles: ['admin', 'operativo'] },
  { label: 'FUEC', icon: 'fuec', to: '/fuec', desc: 'Extracto del contrato', roles: ['admin', 'operativo', 'propietario'] },
  { label: 'Preoperacionales', icon: 'checklist', to: '/preoperacionales', desc: 'Revisiones diarias', roles: ['admin', 'operativo', 'propietario', 'mantenimiento'] },
  { label: 'Plan de rodamiento', icon: 'rodamiento', to: '/rodamiento', desc: 'Programación por días', roles: ['admin', 'operativo', 'propietario'] },
  { label: 'Ficha de mantenimiento', icon: 'mantenimiento', to: '/mantenimiento', desc: 'Preventivo y correctivo', roles: ['admin', 'admin_empresa', 'operativo', 'mantenimiento'] },
  { label: 'Cobros', icon: 'fuec', to: '/cobros', desc: 'Cuotas mensuales por vehículo', roles: ['admin', 'propietario'] },
  { label: 'Empresas', icon: 'empresa', to: '/empresas', desc: 'Plataforma de cada empresa', roles: ['admin'] },
  { label: 'Usuarios', icon: 'usuarios', to: '/usuarios', desc: 'Accesos y roles', roles: ['admin'] },
  { label: 'Reportes', icon: 'reportes', to: '/reportes', desc: 'Vencimientos del mes', roles: ['admin', 'admin_empresa', 'operativo'] },
  { label: 'Avisos', icon: 'megafono', to: '/avisos', desc: 'Novedades para el equipo', roles: ['admin', 'admin_empresa', 'operativo'] },
  { label: 'Cotizaciones', icon: 'cotizacion', to: '/cotizaciones', desc: 'Propuestas y brochure', roles: ['admin'] },
  { label: 'Historial', icon: 'libro', to: '/historial', desc: 'Registro de cambios', roles: ['admin'] },
  { label: 'Permisos por rol', icon: 'permisos', to: '/permisos', desc: 'Qué ve cada rol', roles: ['admin'] },
  { label: 'Contenido del sitio', icon: 'contenido', to: '/contenido', desc: 'Textos de la página', roles: ['admin'] },
  { label: 'Almacenamiento', icon: 'almacenamiento', to: '/almacenamiento', desc: 'Espacio y optimización', roles: ['admin'] },
]

export default function Inicio() {
  const navigate = useNavigate()
  const { rol, esAdmin, esPropietario, propietarioId, nombreUsuario, empresaIdUsuario } = useAuth()
  const { empresa } = useEmpresa() || {}
  // El aviso de cobros vencidos es SOLO para el propietario.
  const [vencidos, setVencidos] = useState([])
  useEffect(() => {
    if (!(esPropietario && propietarioId) || !empresa?.id) { setVencidos([]); return }
    (async () => {
      const [cs, vs] = await Promise.all([
        listCobros({ empresaId: empresa.id, estado: 'pendiente' }).catch(() => []),
        listVehiculos({ empresaId: empresa.id }).catch(() => []),
      ])
      const mios = new Set(vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)).map((v) => String(v.id)))
      setVencidos(cs.filter((c) => cobroVencido(c) && mios.has(String(c.vehiculo_id))))
    })().catch(() => setVencidos([]))
  }, [empresa?.id, esPropietario, propietarioId])
  // El admin genera los cobros del mes en segundo plano, pero NO ve el aviso.
  useEffect(() => {
    if ((esAdmin || rol === 'admin_empresa') && empresa?.id) autoGenerarCobrosSiToca(empresa).catch(() => {})
  }, [empresa?.id, esAdmin, rol])
  const totalVencido = useMemo(() => vencidos.reduce((s, c) => s + (Number(c.monto) || 0), 0), [vencidos])
  // El Administrador de empresa ve los módulos de nivel admin, salvo los del sistema (Movtek).
  const SISTEMA_SOLO = ['/empresas', '/almacenamiento', '/permisos']
  const modulos = MODULOS.filter((m) => {
    const def = m.roles.includes(rol) ||
      (rol === 'admin_empresa' && m.roles.includes('admin') && !SISTEMA_SOLO.includes(m.to))
    if (rol !== 'admin' && esConfigurable(m.to)) return moduloHabilitado(empresa, rol, m.to)
    return def
  }
  )
  const nombreEmp = empresa?.nombre || 'Movtek'

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">{nombreUsuario ? `Hola, ${nombreUsuario}` : 'Inicio'}</h1>
        <p className="mt-1 text-sm text-ink-soft">Panel de {nombreEmp}. Accede rápido a tus módulos.</p>
      </div>

      {vencidos.length > 0 && (
        <button onClick={() => navigate('/cobros')} className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-coral-400/50 bg-coral-400/10 px-4 py-3 text-left">
          <span className="text-xl">🔴</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-coral-600">Tienes {vencidos.length} cobro(s) pendiente(s) vencido(s)</p>
            <p className="text-xs text-ink-soft">Total pendiente vencido: <b>${totalVencido.toLocaleString('es-CO')}</b>. Se pasó el día 10 del mes. Toca para ver el detalle.</p>
          </div>
          <span className="rounded-lg bg-coral-500 px-3 py-1.5 text-xs font-bold text-white">Ver cobros</span>
        </button>
      )}

      {esAdmin && (
        <a href="/apk/movtek.apk" download
          className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-left transition hover:bg-brand-100">
          <span className="text-xl">📲</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-brand-700">Descarga la app de Movtek</p>
            <p className="text-xs text-ink-soft">Instálala en tu celular para administrar todo desde la app. Toca para descargar el APK.</p>
          </div>
          <span className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-bold text-white">Descargar</span>
        </a>
      )}

      <div>
        <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-ink-faint">Módulos</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {modulos.map((m) => (
            <button key={m.label} onClick={() => navigate(m.to)} className="card p-5 text-left transition hover:shadow-glow">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon name={m.icon} className="h-6 w-6" /></div>
              <p className="mt-3 font-display font-bold text-ink">{m.label}</p>
              <p className="text-xs text-ink-soft">{m.desc}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
