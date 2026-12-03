import { useEffect, useRef, useState } from 'react'
import { getTema, setTema } from '../lib/tema'

// Botón compacto de tema (para el header móvil del panel): abre un menú
// con Automático / Claro / Oscuro. En PC el selector vive en la barra lateral.
const OPC = [
  ['auto', '🌗', 'Automático'],
  ['light', '☀️', 'Claro'],
  ['dark', '🌙', 'Oscuro'],
]

export default function MenuTema({ className = '' }) {
  const [abierto, setAbierto] = useState(false)
  const [t, setT] = useState(getTema())
  const ref = useRef(null)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('touchstart', fuera)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('touchstart', fuera) }
  }, [abierto])

  const icono = (OPC.find(([v]) => v === t) || OPC[0])[1]
  const cambiar = (v) => { setT(v); setTema(v); setAbierto(false) }

  return (
    <div className={`relative ${className}`} ref={ref}>
      <button onClick={() => setAbierto((a) => !a)} title="Tema" aria-label="Cambiar tema"
        className="grid h-9 w-9 place-items-center rounded-xl bg-cloud text-base text-ink-soft hover:text-ink">
        {icono}
      </button>
      {abierto && (
        <div className="absolute right-0 z-50 mt-2 w-44 overflow-hidden rounded-xl border border-cloud-line bg-white shadow-card">
          <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Tema</div>
          {OPC.map(([v, ic, l]) => (
            <button key={v} onClick={() => cambiar(v)}
              className={`flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold ${t === v ? 'bg-brand-50 text-brand-600' : 'text-ink-soft hover:bg-cloud'}`}>
              <span className="text-base">{ic}</span>
              <span>{l}</span>
              {t === v && <span className="ml-auto text-brand-500">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
