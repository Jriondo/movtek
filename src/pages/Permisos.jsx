import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { saveEmpresa } from '../lib/db'
import { MODULOS_CONFIGURABLES, ROLES_PERMISO, moduloHabilitado } from '../lib/modulos'

// Configura, POR EMPRESA, qué módulos ve cada rol. Solo el superadministrador.
// Lo que se cambia aquí aplica únicamente a la empresa activa (no afecta a las demás).
export default function Permisos() {
  const { esAdmin } = useAuth()
  const { empresa, recargarEmpresas } = useEmpresa() || {}
  const [config, setConfig] = useState({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  // "Movtek" es la plataforma maestra (no es una empresa real en la base). Los permisos
  // son POR EMPRESA, así que aquí hay que elegir primero una empresa real.
  const esMaestra = !empresa?.id || empresa.id === 'movtek' || !!empresa?.es_maestra || (empresa?.nombre || '').toLowerCase() === 'movtek'

  // Inicializa (y re-inicializa al cambiar de empresa) con lo que ve hoy cada rol.
  useEffect(() => {
    const c = {}
    for (const r of ROLES_PERMISO) {
      c[r.value] = {}
      for (const m of MODULOS_CONFIGURABLES) c[r.value][m.to] = moduloHabilitado(empresa, r.value, m.to)
    }
    setConfig(c)
    setMsg('')
  }, [empresa?.id])

  const toggle = (rol, to) => setConfig((o) => ({ ...o, [rol]: { ...o[rol], [to]: !o[rol]?.[to] } }))

  async function guardar() {
    if (!empresa?.id) return
    if (esMaestra) { setMsg('Primero elige una empresa (arriba, selector de empresa). Los permisos se configuran por empresa, no en Movtek.'); return }
    setBusy(true); setMsg('')
    const modulos_rol = {}
    for (const r of ROLES_PERMISO) {
      modulos_rol[r.value] = MODULOS_CONFIGURABLES.filter((m) => config[r.value]?.[m.to]).map((m) => m.to)
    }
    try {
      await saveEmpresa({ id: empresa.id, modulos_rol })
      await recargarEmpresas?.()
      setMsg(`✅ Permisos guardados para ${empresa?.nombre || 'la empresa'}.`)
    } catch (e) {
      setMsg('No se pudo guardar. ' + (e?.message || ''))
    }
    setBusy(false)
  }

  if (!esAdmin) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-ink">Acceso restringido</p>
        <p className="mt-1 text-sm text-ink-soft">Solo el administrador del sistema puede configurar los permisos.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">🔐 Permisos por rol</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Marca qué módulos ve cada rol en <b>{empresa?.nombre || 'esta empresa'}</b>. Los cambios aplican solo a esta empresa, no a las demás.
        </p>
      </div>

      {esMaestra && (
        <p className="rounded-xl bg-amber-400/15 px-4 py-3 text-sm font-semibold text-amber-700">
          ⚠️ Estás en <b>Movtek</b> (la plataforma), que no es una empresa. Elige primero una empresa en el selector de arriba para configurar sus permisos.
        </p>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="bg-cloud text-left">
              <th className="px-4 py-3 font-bold text-ink">Módulo</th>
              {ROLES_PERMISO.map((r) => (
                <th key={r.value} className="px-3 py-3 text-center font-bold text-ink">{r.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULOS_CONFIGURABLES.map((m) => (
              <tr key={m.to} className="border-t border-cloud-line">
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-ink">{m.label}</td>
                {ROLES_PERMISO.map((r) => (
                  <td key={r.value} className="px-3 py-2.5 text-center">
                    <input type="checkbox" className="h-4 w-4 accent-brand-500"
                      checked={!!config[r.value]?.[m.to]} onChange={() => toggle(r.value, m.to)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {msg && <p className={`rounded-xl px-4 py-2.5 text-sm font-medium ${msg.startsWith('✅') ? 'bg-mint-500/15 text-mint-600' : 'bg-coral-400/15 text-coral-500'}`}>{msg}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={guardar} disabled={busy || esMaestra} className="btn-primary">{busy ? 'Guardando…' : '💾 Guardar permisos'}</button>
        <p className="text-xs text-ink-faint">El superadministrador siempre ve todos los módulos. Los módulos del sistema (Empresas, Usuarios, etc.) son solo para el superadministrador.</p>
      </div>
    </div>
  )
}
