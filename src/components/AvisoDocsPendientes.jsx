import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { listDocsPendientes } from '../lib/db'

// Sonido corto de "campanita" cuando llega un documento nuevo. Usa el audio del navegador
// (no necesita ningún archivo) y nunca rompe si el navegador lo bloquea.
let _audioCtx = null
function sonarCampanita() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (!_audioCtx) _audioCtx = new AC()
    if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {})
    const ahora = _audioCtx.currentTime
    // Dos notas suaves (ding-dong), agradables y breves.
    ;[ [880, 0], [1320, 0.16] ].forEach(([freq, t]) => {
      const osc = _audioCtx.createOscillator()
      const vol = _audioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      vol.gain.setValueAtTime(0.0001, ahora + t)
      vol.gain.exponentialRampToValueAtTime(0.25, ahora + t + 0.03)
      vol.gain.exponentialRampToValueAtTime(0.0001, ahora + t + 0.5)
      osc.connect(vol).connect(_audioCtx.destination)
      osc.start(ahora + t)
      osc.stop(ahora + t + 0.55)
    })
  } catch { /* si el navegador bloquea el sonido, no pasa nada */ }
}

// Aviso GLOBAL de documentos por revisar: queda fijo ARRIBA, en cualquier pantalla de la
// plataforma, mientras haya documentos subidos por propietarios/conductores sin aprobar.
// Antes el aviso vivía solo dentro del módulo Vehículos; ahora acompaña al administrador/
// operativo por toda la app y desaparece solo cuando no queda ninguno pendiente.
export default function AvisoDocsPendientes() {
  const { rol, esAdmin } = useAuth()
  const { empresa } = useEmpresa()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [cantidad, setCantidad] = useState(0)
  const previo = useRef(null)   // último conteo conocido (para avisar solo cuando SUBE)

  // Quién revisa/aprueba documentos: superadmin, administrador de empresa y operativo.
  const puedeGestionar = esAdmin || rol === 'admin' || rol === 'admin_empresa' || rol === 'operativo'

  useEffect(() => {
    if (!puedeGestionar) { setCantidad(0); return }
    let vivo = true
    async function cargar() {
      const docs = await listDocsPendientes({ empresaId: empresa?.id }).catch(() => [])
      if (!vivo) return
      const n = docs.length
      // Suena la campanita solo cuando llega uno NUEVO (el número sube), no al cargar la página.
      if (previo.current != null && n > previo.current) sonarCampanita()
      previo.current = n
      setCantidad(n)
    }
    cargar()
    // Se refresca al cambiar de pantalla, al volver a la pestaña y cada 25 s,
    // para que el número suba al subir un documento y baje al aprobarlo/rechazarlo.
    const onFoco = () => cargar()
    window.addEventListener('focus', onFoco)
    const t = setInterval(cargar, 25000)
    return () => { vivo = false; window.removeEventListener('focus', onFoco); clearInterval(t) }
  }, [puedeGestionar, empresa?.id, pathname])

  if (!puedeGestionar || cantidad < 1) return null

  // Si ya estamos en Vehículos (donde está la cola completa), no repetimos el botón de ir allá.
  const enVehiculos = pathname === '/vehiculos'

  return (
    <div className="sticky top-2 z-30 mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-amber-400 bg-amber-200 px-4 py-2.5 shadow-md ring-2 ring-amber-300/60 print:hidden">
      {/* Punto rojo que late, como una notificación nueva. */}
      <span className="relative flex h-3 w-3 flex-none">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-coral-400 opacity-75" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-coral-500" />
      </span>
      <span className="text-lg">📥</span>
      <p className="min-w-0 text-sm font-extrabold text-amber-900">
        Tienes {cantidad} documento{cantidad === 1 ? '' : 's'} por revisar
        <span className="font-semibold text-amber-800"> · subido{cantidad === 1 ? '' : 's'} por propietarios o conductores.</span>
      </p>
      {!enVehiculos && (
        <button onClick={() => navigate('/vehiculos')}
          className="ml-auto rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-amber-600">
          Revisar ahora
        </button>
      )}
    </div>
  )
}
