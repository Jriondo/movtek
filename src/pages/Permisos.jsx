import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { saveEmpresa } from '../lib/db'
import { MODULOS_CONFIGURABLES, ROLES_PERMISO, moduloHabilitado } from '../lib/modulos'

// Configura, POR EMPRESA, qué módulos ve cada rol. Solo el superadministrador.
// Lo que se cambia aquí aplica únicamente a la empresa activa (no afecta a las demás).
// ¿Es la plataforma maestra (Movtek) y no una empresa real? Los permisos son por empresa.
const esEmpresaMaestra = (e) => !e?.id || e.id === 'movtek' || !!e?.es_maestra || (e?.nombre || '').toLowerCase() === 'movtek'

export default function Permisos() {
  const { esAdmin } = useAuth()
  const { empresa, empresas, recargarEmpresas } = useEmpresa() || {}
  const [config, setConfig] = useState({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  // "Movtek" es la plataforma maestra (no es una empresa real en la base). Los permisos
  // son POR EMPRESA, así que aquí hay que elegir primero una empresa real.
  const esMaestra = esEmpresaMaestra(empresa)

  // Empresas reales (sin contar la plataforma Movtek): a estas se les puede aplicar permisos.
  const empresasReales = (empresas || []).filter((e) => !esEmpresaMaestra(e))

  // Convierte los checkboxes marcados en el formato que guarda la base (modulos_rol).
  function configAModulosRol() {
    const modulos_rol = {}
    for (const r of ROLES_PERMISO) {
      modulos_rol[r.value] = MODULOS_CONFIGURABLES.filter((m) => config[r.value]?.[m.to]).map((m) => m.to)
    }
    return modulos_rol
  }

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
    try {
      await saveEmpresa({ id: empresa.id, modulos_rol: configAModulosRol() })
      await recargarEmpresas?.()
      setMsg(`✅ Permisos guardados para ${empresa?.nombre || 'la empresa'}.`)
    } catch (e) {
      setMsg('No se pudo guardar. ' + (e?.message || ''))
    }
    setBusy(false)
  }

  // Aplica ESTA misma configuración a TODAS las empresas (para que todas tengan los mismos roles).
  async function aplicarATodas() {
    if (!empresasReales.length) return
    const ok = window.confirm(
      `Vas a dejar estos mismos permisos en las ${empresasReales.length} empresas:\n\n` +
      empresasReales.map((e) => `• ${e.nombre}`).join('\n') +
      `\n\nEsto reemplaza la configuración actual de cada una. ¿Continuar?`
    )
    if (!ok) return
    setBusy(true); setMsg('')
    const modulos_rol = configAModulosRol()
    let hechas = 0
    const fallidas = []
    for (const e of empresasReales) {
      try { await saveEmpresa({ id: e.id, modulos_rol }); hechas++ }
      catch (err) { fallidas.push(e.nombre) }
    }
    await recargarEmpresas?.()
    if (fallidas.length) setMsg(`⚠️ Aplicado a ${hechas} de ${empresasReales.length}. No se pudo en: ${fallidas.join(', ')}.`)
    else setMsg(`✅ Mismos permisos aplicados a las ${hechas} empresas.`)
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
        <button onClick={aplicarATodas} disabled={busy || empresasReales.length < 2}
          className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-bold text-brand-600 transition hover:bg-brand-100 disabled:opacity-50"
          title="Deja estos mismos permisos en todas las empresas">
          🏢 Aplicar a todas las empresas
        </button>
      </div>
      <p className="-mt-2 text-xs text-ink-faint">
        «Aplicar a todas» deja esta misma configuración en las {empresasReales.length} empresas, para que todos los roles sean iguales en todas.
        El superadministrador siempre ve todos los módulos; los módulos del sistema (Empresas, Usuarios, etc.) son solo para él.
      </p>
    </div>
  )
}
