import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'

// Selector SOLO para la superadministradora de Movtek: cambia la empresa activa
// sin cerrar sesión. La lista incluye "Movtek" (plataforma principal) + todas las
// empresas. Al elegir, el contexto recarga en la plataforma de esa empresa.
export default function SelectorEmpresaAdmin({ className = '', compact = false }) {
  const { rolReal } = useAuth() || {}
  const { empresa, empresas, cambiarEmpresa } = useEmpresa() || {}

  // Este selector es exclusivo del superadmin; para otros roles existe SelectorEmpresaUsuario.
  if (rolReal !== 'admin') return null
  if (!empresas || empresas.length <= 1) return null

  const select = (
    <select
      aria-label="Cambiar de empresa"
      className="w-full rounded-xl border border-cloud-line bg-cloud px-3 py-2 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-400"
      value={empresa?.id || 'movtek'}
      onChange={(e) => cambiarEmpresa(e.target.value)}>
      {empresas.map((e) => (
        <option key={e.id} value={e.id}>{e.nombre}</option>
      ))}
    </select>
  )

  if (compact) return <div className={`min-w-0 max-w-[48vw] ${className}`}>{select}</div>

  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block px-1 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Empresa activa</span>
      {select}
    </label>
  )
}
