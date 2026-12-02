import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { slugify } from '../lib/db'

// Selector para usuarios que pertenecen a VARIAS empresas: cambia de empresa sin cerrar sesión.
// Al elegir, recarga en /e/<slug> para que el acceso se resuelva con la ficha de esa empresa.
export default function SelectorEmpresaUsuario({ className = '', compact = false }) {
  const { empresasUsuario } = useAuth() || {}
  const { empresa, empresas } = useEmpresa() || {}

  const idsMios = new Set((empresasUsuario || []).map(String))
  const misEmpresas = (empresas || []).filter((e) => idsMios.has(String(e.id)))

  // Si solo está en una (o ninguna) empresa, no hay nada que elegir.
  if (misEmpresas.length <= 1) return null

  function irA(id) {
    const e = misEmpresas.find((x) => String(x.id) === String(id))
    if (!e || String(e.id) === String(empresa?.id)) return
    const slug = e.slug || slugify(e.nombre || '')
    window.location.assign(slug ? `/e/${slug}` : '/')
  }

  const select = (
    <select
      aria-label="Cambiar de empresa"
      className="w-full rounded-xl border border-cloud-line bg-cloud px-3 py-2 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-400"
      value={empresa?.id || ''} onChange={(e) => irA(e.target.value)}>
      {misEmpresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
    </select>
  )

  if (compact) return <div className={`min-w-0 max-w-[48vw] ${className}`}>{select}</div>

  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block px-1 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Empresa</span>
      {select}
    </label>
  )
}
