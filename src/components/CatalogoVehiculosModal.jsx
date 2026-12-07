import { useEffect, useMemo, useState } from 'react'
import { getCatalogoVeh, saveCatalogoVeh } from '../lib/db'
import { CLASES, MARCAS, marcasCon, lineasDe } from '../lib/vehiculoOpciones'

// Administrador del CATÁLOGO PROPIO de vehículos (clases, marcas y líneas).
// Es GLOBAL para toda la plataforma. Lo base viene en la app y aquí solo se AGREGAN
// o se QUITAN los extra que ponga el administrador. Solo lo ve el superadministrador.
const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '')

export default function CatalogoVehiculosModal({ onClose, onSaved }) {
  const [cat, setCat] = useState({ clases: [], marcas: [], lineas: {} })
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState('')
  // Entradas de texto
  const [nuevaClase, setNuevaClase] = useState('')
  const [nuevaMarca, setNuevaMarca] = useState('')
  const [marcaSel, setMarcaSel] = useState('')
  const [nuevaLinea, setNuevaLinea] = useState('')

  useEffect(() => {
    getCatalogoVeh().then((c) => { setCat(c); setCargando(false) }).catch(() => setCargando(false))
  }, [])

  const marcasTodas = useMemo(() => marcasCon(cat), [cat])
  // Líneas que el admin agregó para la marca elegida (solo las propias, que sí se pueden quitar).
  const lineasPropias = useMemo(() => {
    if (!marcaSel || !cat.lineas) return []
    const mk = Object.keys(cat.lineas).find((k) => norm(k) === norm(marcaSel))
    return (mk && cat.lineas[mk]) || []
  }, [cat, marcaSel])
  // Todas las líneas (base + propias) de la marca elegida, solo para mostrar cuántas hay.
  const lineasTotales = useMemo(() => marcaSel ? lineasDe(marcaSel, cat) : [], [cat, marcaSel])

  const yaExiste = (lista, valor) => lista.some((x) => norm(x) === norm(valor))

  function agregarClase() {
    const v = nuevaClase.trim(); if (!v) return
    if (yaExiste(CLASES, v) || yaExiste(cat.clases, v)) { setNuevaClase(''); return }
    setCat((c) => ({ ...c, clases: [...c.clases, v] })); setNuevaClase('')
  }
  function quitarClase(v) { setCat((c) => ({ ...c, clases: c.clases.filter((x) => x !== v) })) }

  function agregarMarca() {
    const v = nuevaMarca.trim(); if (!v) return
    if (yaExiste(MARCAS, v) || yaExiste(cat.marcas, v)) { setNuevaMarca(''); return }
    setCat((c) => ({ ...c, marcas: [...c.marcas, v] })); setNuevaMarca('')
  }
  function quitarMarca(v) {
    setCat((c) => {
      const lineas = { ...c.lineas }
      const mk = Object.keys(lineas).find((k) => norm(k) === norm(v))
      if (mk) delete lineas[mk]
      return { ...c, marcas: c.marcas.filter((x) => x !== v), lineas }
    })
  }

  function agregarLinea() {
    const v = nuevaLinea.trim(); if (!v || !marcaSel) return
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
        ? '✅ Guardado. Las nuevas opciones ya están disponibles para todas las empresas.'
        : '✅ Guardado en este dispositivo. Para que lo vean TODOS, falta correr una vez el paso de Supabase (archivo supabase/catalogo_vehiculos.sql).')
      onSaved && onSaved(cat)
    } catch {
      setAviso('⚠️ No se pudo guardar. Intenta de nuevo.')
    } finally { setGuardando(false) }
  }

  const Chip = ({ children, onRemove }) => (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-cloud-line bg-cloud px-3 py-1 text-xs font-semibold text-ink">
      {children}
      <button type="button" onClick={onRemove} title="Quitar" aria-label="Quitar"
        className="grid h-4 w-4 place-items-center rounded-full bg-ink-faint/20 text-ink-soft hover:bg-coral-500 hover:text-white">✕</button>
    </span>
  )

  const onEnter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn() } }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6 print:hidden">
      <div className="card w-full max-w-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">Catálogo de vehículos</h2>
            <p className="mt-1 text-sm text-ink-soft">Agrega clases, marcas y líneas propias. Se suman a las que ya trae la plataforma y quedan disponibles para <b>todas las empresas</b>.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" title="Cerrar"
            className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-cloud text-lg text-ink-soft hover:text-ink">✕</button>
        </div>

        {cargando ? (
          <p className="py-10 text-center text-sm text-ink-faint">Cargando…</p>
        ) : (
          <div className="mt-5 flex flex-col gap-6">
            {/* CLASES */}
            <section>
              <h3 className="text-sm font-bold text-ink">Clases</h3>
              <div className="mt-2 flex gap-2">
                <input className="input flex-1" value={nuevaClase} onChange={(e) => setNuevaClase(e.target.value)} onKeyDown={onEnter(agregarClase)} placeholder="Ej. Busetón, Vagoneta…" />
                <button type="button" className="btn-primary flex-none" onClick={agregarClase}>+ Agregar</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {cat.clases.length === 0
                  ? <span className="text-xs text-ink-faint">Aún no has agregado clases propias.</span>
                  : cat.clases.map((v) => <Chip key={v} onRemove={() => quitarClase(v)}>{v}</Chip>)}
              </div>
            </section>

            {/* MARCAS */}
            <section className="border-t border-cloud-line pt-5">
              <h3 className="text-sm font-bold text-ink">Marcas</h3>
              <div className="mt-2 flex gap-2">
                <input className="input flex-1" value={nuevaMarca} onChange={(e) => setNuevaMarca(e.target.value)} onKeyDown={onEnter(agregarMarca)} placeholder="Ej. Agrale, Marcopolo…" />
                <button type="button" className="btn-primary flex-none" onClick={agregarMarca}>+ Agregar</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {cat.marcas.length === 0
                  ? <span className="text-xs text-ink-faint">Aún no has agregado marcas propias.</span>
                  : cat.marcas.map((v) => <Chip key={v} onRemove={() => quitarMarca(v)}>{v}</Chip>)}
              </div>
            </section>

            {/* LÍNEAS */}
            <section className="border-t border-cloud-line pt-5">
              <h3 className="text-sm font-bold text-ink">Líneas por marca</h3>
              <p className="mt-1 text-xs text-ink-soft">Elige una marca y agrega sus líneas.</p>
              <select className="input mt-2" value={marcaSel} onChange={(e) => { setMarcaSel(e.target.value); setNuevaLinea('') }}>
                <option value="">— Elige una marca —</option>
                {marcasTodas.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              {marcaSel && (
                <>
                  <div className="mt-2 flex gap-2">
                    <input className="input flex-1" value={nuevaLinea} onChange={(e) => setNuevaLinea(e.target.value)} onKeyDown={onEnter(agregarLinea)} placeholder={`Nueva línea de ${marcaSel}…`} />
                    <button type="button" className="btn-primary flex-none" onClick={agregarLinea}>+ Agregar</button>
                  </div>
                  <p className="mt-2 text-xs text-ink-faint">{lineasTotales.length} línea{lineasTotales.length !== 1 ? 's' : ''} en total para {marcaSel} (base + propias).</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {lineasPropias.length === 0
                      ? <span className="text-xs text-ink-faint">Aún no has agregado líneas propias a esta marca.</span>
                      : lineasPropias.map((v) => <Chip key={v} onRemove={() => quitarLinea(v)}>{v}</Chip>)}
                  </div>
                </>
              )}
            </section>

            {aviso && <p className="rounded-xl bg-cloud px-3 py-2 text-sm font-semibold text-ink">{aviso}</p>}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-cloud-line pt-4">
              <button type="button" className="btn-ghost" onClick={onClose}>Cerrar</button>
              <button type="button" className="btn-primary" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar catálogo'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
