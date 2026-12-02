import { useState } from 'react'
import { getTema, setTema } from '../lib/tema'

// Selector de tema para el COMPUTADOR: Automático (según el PC), Claro u Oscuro.
// En la app/APK el tema es siempre oscuro, así que este control vive en el menú lateral (solo PC).
const OPC = [['auto', 'Auto'], ['light', 'Claro'], ['dark', 'Oscuro']]

export default function SelectorTema() {
  const [t, setT] = useState(getTema())
  const cambiar = (v) => { setT(v); setTema(v) }
  return (
    <div className="mt-3">
      <span className="mb-1 block px-1 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Tema</span>
      <div className="flex gap-1 rounded-xl bg-cloud p-1">
        {OPC.map(([v, l]) => (
          <button key={v} onClick={() => cambiar(v)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${t === v ? 'bg-white text-brand-600 shadow-card' : 'text-ink-soft hover:text-ink'}`}>
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}
