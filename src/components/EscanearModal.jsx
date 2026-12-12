import { useRef, useState } from 'react'
import { imagenesAPdf } from '../lib/scan'

const leerDataUrl = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file) })

// Escáner: toma 1+ fotos con la cámara (o elige imágenes) y las une en UN PDF.
// onReady recibe el dataURL del PDF generado.
export default function EscanearModal({ onReady, onClose }) {
  const [paginas, setPaginas] = useState([])   // dataURLs de imagen
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)

  async function agregar(e) {
    const files = Array.from(e.target.files || []); e.target.value = ''
    if (!files.length) return
    const nuevas = []
    for (const f of files) { if (/^image\//.test(f.type)) nuevas.push(await leerDataUrl(f)) }
    setPaginas((p) => [...p, ...nuevas])
  }
  async function generar() {
    if (!paginas.length || busy) return
    setBusy(true)
    try { const pdf = await imagenesAPdf(paginas); onReady(pdf) }
    catch (e) { alert('No se pudo armar el PDF: ' + (e?.message || '')); setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <div className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-display text-base font-extrabold text-ink">📷 Escanear documento</h3>
        <p className="mt-1 text-xs text-ink-soft">Toma una foto por cada página. Se unen en un solo PDF.</p>
        <input ref={inputRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={agregar} />
        {paginas.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {paginas.map((p, i) => (
              <div key={i} className="relative">
                <img src={p} alt={`Página ${i + 1}`} className="h-24 w-full rounded-lg border border-cloud-line object-cover" />
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[10px] font-bold text-white">{i + 1}</span>
                <button onClick={() => setPaginas((ps) => ps.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-coral-500 text-xs text-white">×</button>
              </div>
            ))}
          </div>
        )}
        <button onClick={() => inputRef.current?.click()} className="btn-ghost mt-3 w-full">{paginas.length ? '📷 Agregar otra página' : '📷 Tomar foto'}</button>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={generar} disabled={!paginas.length || busy} className="btn-primary">{busy ? 'Armando PDF…' : `Usar (${paginas.length})`}</button>
        </div>
      </div>
    </div>
  )
}
