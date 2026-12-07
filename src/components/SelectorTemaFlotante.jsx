import { useState } from 'react'
import { getTema, setTema } from '../lib/tema'

// Selector de tema FLOTANTE (abajo a la derecha) para las páginas públicas de Movtek,
// igual al que usa el portal de cada empresa: Claro / Auto / Oscuro.
export default function SelectorTemaFlotante() {
  const [t, setT] = useState(getTema())
  const cambiar = (v) => { setT(v); setTema(v) }
  const opc = [['light', 'Claro'], ['auto', 'Auto'], ['dark', 'Oscuro']]
  return (
    <div className="selector-tema-flotante fixed bottom-4 right-4 z-40 inline-flex items-center gap-1 rounded-full border border-cloud-line bg-white/95 p-1 text-[11px] shadow-lg ring-1 ring-black/5 backdrop-blur print:hidden">
      {opc.map(([v, lbl]) => (
        <button key={v} onClick={() => cambiar(v)} title={`Ver en modo ${lbl}`} aria-label={`Ver en modo ${lbl}`}
          className={`rounded-full px-2.5 py-1 font-semibold transition ${t === v ? 'bg-brand-500 text-white shadow-sm' : 'text-ink-soft hover:text-ink'}`}>
          {lbl}
        </button>
      ))}
    </div>
  )
}
