import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { activarPushPlataforma } from '../lib/push'

// Botón para que el ADMINISTRADOR / OPERATIVO active las notificaciones al celular
// (le avisan cuando suben un documento por revisar). El permiso del navegador exige un
// toque, por eso es un botón. Cuando ya está activo no muestra nada.
export default function BotonAvisosCelular() {
  const { rol, esAdmin, user } = useAuth()
  const { empresa } = useEmpresa()
  const soporta = typeof window !== 'undefined' && 'Notification' in window
  const [estado, setEstado] = useState(() => (soporta ? Notification.permission : 'no'))
  const [ocupado, setOcupado] = useState(false)
  const [oculto, setOculto] = useState(() => {
    try { return sessionStorage.getItem('mv_push_oculto') === '1' } catch { return false }
  })

  const puedeGestionar = esAdmin || rol === 'admin' || rol === 'admin_empresa' || rol === 'operativo'

  // Si ya dio permiso, aseguramos EN SILENCIO que este dispositivo quede suscrito
  // (p. ej. tras cambiar de celular o reinstalar), sin volver a preguntar nada.
  useEffect(() => {
    if (!puedeGestionar || !soporta) return
    if (Notification.permission === 'granted') {
      activarPushPlataforma({ empresa, email: user?.email }).catch(() => {})
    }
  }, [puedeGestionar, soporta, empresa?.id, user?.email])

  if (!puedeGestionar || !soporta) return null
  if (estado === 'granted') return null   // ya activo → no estorbamos
  if (oculto) return null

  async function activar() {
    setOcupado(true)
    await activarPushPlataforma({ empresa, email: user?.email }).catch(() => {})
    setOcupado(false)
    setEstado(Notification.permission)
  }
  function ocultar() {
    setOculto(true)
    try { sessionStorage.setItem('mv_push_oculto', '1') } catch {}
  }

  // Permiso bloqueado antes: el navegador ya no muestra el cuadro; hay que ir a Ajustes.
  if (estado === 'denied') {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-cloud-line bg-cloud px-4 py-2.5 text-sm text-ink-soft">
        <span>🔕 Los avisos al celular están bloqueados. Actívalos en los ajustes del navegador (Notificaciones) para este sitio.</span>
        <button onClick={ocultar} className="ml-auto text-ink-faint hover:text-ink" aria-label="Ocultar">✕</button>
      </div>
    )
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border-2 border-brand-200 bg-brand-50 px-4 py-2.5">
      <span className="text-lg">🔔</span>
      <p className="min-w-0 text-sm font-semibold text-brand-700">
        Activa los avisos al celular para enterarte cuando suban un documento por revisar.
      </p>
      <div className="ml-auto flex items-center gap-2">
        <button onClick={activar} disabled={ocupado}
          className="rounded-lg bg-brand-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-60">
          {ocupado ? 'Activando…' : 'Activar'}
        </button>
        <button onClick={ocultar} className="text-ink-faint hover:text-ink" aria-label="Ahora no">✕</button>
      </div>
    </div>
  )
}
