import { useEffect, useMemo, useState } from 'react'
import { getCatalogoVeh, saveCatalogoVeh } from '../lib/db'
import { marcasCon, lineasDe, compactarLinea } from '../lib/vehiculoOpciones'

// Administrador de LÍNEAS por marca. Las líneas base vienen en la app; aquí el
// superadministrador AGREGA o QUITA las líneas propias que falten para cada marca.
// Es GLOBAL para toda la plataforma. (Las clases son una lista fija oficial y no
// se administran aquí.)
const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '')

export default function CatalogoVehiculosModal({ onClose, onSaved }) {
  const [cat, setCat] = useState({ clases: [], marcas: [], lineas: {} })
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [marcaSel, setMarcaSel] = useState('')
  const [nuevaLinea, setNuevaLinea] = useState('')

  useEffect(() => {
    getCatalogoVeh().then((c) => { setCat(c); setCargando(false) }).catch(() => setCargando(false))
  }, [])

  const marcasTodas = useMemo(() => marcasCon(cat), [cat])
  // Líneas propias (agregadas por el admin) de la marca elegida: estas sí se pueden quitar.
  const lineasPropias = useMemo(() => {
    if (!marcaSel || !cat.lineas) return []
    const mk = Object.keys(cat.lineas).find((k) => norm(k) === norm(marcaSel))
    return (mk && cat.lineas[mk]) || []
  }, [cat, marcaSel])
  // Todas las líneas (base + propias) de la marca elegida, para mostrar el total.
  const lineasTotales = useMemo(() => marcaSel ? lineasDe(marcaSel, cat) : [], [cat, marcaSel])

  const yaExiste = (lista, valor) => lista.some((x) => norm(x) === norm(valor))

  function agregarLinea() {
    const v = compactarLinea(nuevaLinea.trim()); if (!v || !marcaSel) return
    if (yaExiste(lineasTotales, v)) { setNuevaLinea(''); return }
    setCat((c) => {
      const lineas = { ...c.lineas }
      const mk = Object.keys(lineas).find((k) => norm(k) === norm(marcaSel)) || marcaSel
      lineas[mk] = [...(lineas[mk] || []), v]
      return { ...c, lineas }
    })
    setNuevaLinea('')
  }
  function quitarLinea(v) {
    setCat((c) => {
      const lineas = { ...c.lineas }
      const mk = Object.keys(lineas).find((k) => norm(k) === norm(marcaSel))
      if (mk) { lineas[mk] = (lineas[mk] || []).filter((x) => x !== v); if (!lineas[mk].length) delete lineas[mk] }
      return { ...c, lineas }
    })
  }

  async function guardar() {
    setGuardando(true); setAviso('')
    try {
      const r = await saveCatalogoVeh(cat)
      setAviso(r?.nube
        ? '✅ Guardado. Las nuevas líneas ya están disponibles para todas las empresas.'
        : '✅ Guardado en este dispositivo. Para que lo vean TODOS, falta correr una vez el paso de Supabase (archivo supabase/catalogo_vehiculos.sql).')
      onSaved && onSaved(cat)
    } catch {
      setAviso('⚠️ No se pudo guardar. Intenta de nuevo.')
    } finally { setGuardando(false) }
  }

  const onEnter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn() } }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6 print:hidden">
      <div className="card w-full max-w-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">Líneas por marca</h2>
            <p className="mt-1 text-sm text-ink-soft">Agrega las líneas que falten para cada marca. Se suman a las que ya trae la plataforma y quedan disponibles para <b>todas las empresas</b>.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" title="Cerrar"
            className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-cloud text-lg text-ink-soft hover:text-ink">✕</button>
        </div>

        {cargando ? (
          <p className="py-10 text-center text-sm text-ink-faint">Cargando…</p>
        ) : (
          <div className="mt-5 flex flex-col gap-5">
            <div>
              <label className="label">Marca</label>
              <select className="input" value={marcaSel} onChange={(e) => { setMarcaSel(e.target.value); setNuevaLinea('') }}>
                <option value="">— Elige una marca —</option>
                {marcasTodas.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>

            {marcaSel && (
              <div>
                <label className="label">Nueva línea de {marcaSel}</label>
                <div className="flex gap-2">
                  <input className="input flex-1" value={nuevaLinea} onChange={(e) => setNuevaLinea(compactarLinea(e.target.value))} onKeyDown={onEnter(agregarLinea)} placeholder={`Ej. una línea de ${marcaSel}…`} />
                  <button type="button" className="btn-primary flex-none" onClick={agregarLinea}>+ Agregar</button>
                </div>
                <p className="mt-2 text-xs text-ink-faint">{lineasTotales.length} línea{lineasTotales.length !== 1 ? 's' : ''} en total para {marcaSel} (las de la plataforma + las tuyas).</p>

                <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Líneas agregadas por ti</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {lineasPropias.length === 0
                    ? <span className="text-xs text-ink-faint">Aún no has agregado líneas propias a esta marca.</span>
                    : lineasPropias.map((v) => (
                      <span key={v} className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                        {v}
                        <button type="button" onClick={() => quitarLinea(v)} title="Quitar" aria-label="Quitar"
                          className="grid h-4 w-4 place-items-center rounded-full bg-ink-faint/20 text-ink-soft hover:bg-coral-500 hover:text-white">✕</button>
                      </span>
                    ))}
                </div>
              </div>
            )}

            {aviso && <p className="rounded-xl bg-cloud px-3 py-2 text-sm font-semibold text-ink">{aviso}</p>}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-cloud-line pt-4">
              <button type="button" className="btn-ghost" onClick={onClose}>Cerrar</button>
              <button type="button" className="btn-primary" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
