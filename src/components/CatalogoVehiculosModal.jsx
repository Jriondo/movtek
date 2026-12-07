import { useEffect, useMemo, useState } from 'react'
import { getCatalogoVeh, saveCatalogoVeh } from '../lib/db'
import { marcasCon, lineasDe, compactarLinea } from '../lib/vehiculoOpciones'

// Administrador de LÍNEAS por marca. Las líneas base vienen en la app; aquí el
// administrador AGREGA o QUITA las líneas propias que falten para cada marca.
// Al guardar, si estás dentro de una empresa, PREGUNTA si las nuevas líneas van
// para TODAS las empresas o SOLO para esta. (Las clases son una lista fija oficial.)
const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '')
const lineasBucket = (obj, marca) => { const k = Object.keys(obj || {}).find((x) => norm(x) === norm(marca)); return (k && obj[k]) || [] }

export default function CatalogoVehiculosModal({ onClose, onSaved, empresa }) {
  const empresaId = empresa && empresa.id && empresa.id !== 'movtek' ? empresa.id : null
  const [cat, setCat] = useState({ clases: [], marcas: [], lineas: {}, porEmpresa: {} })
  const [nuevas, setNuevas] = useState({})        // { marca: [líneas añadidas esta sesión] }
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [marcaSel, setMarcaSel] = useState('')
  const [nuevaLinea, setNuevaLinea] = useState('')
  const [preguntarScope, setPreguntarScope] = useState(false)   // muestra la pregunta "¿para todas?"

  useEffect(() => {
    getCatalogoVeh().then((c) => { setCat({ porEmpresa: {}, ...c }); setCargando(false) }).catch(() => setCargando(false))
  }, [])

  const empresaLineas = (empresaId && cat.porEmpresa?.[empresaId]?.lineas) || {}
  const marcasTodas = useMemo(() => marcasCon(cat), [cat])

  // Catálogo efectivo para esta empresa (global + de la empresa + lo nuevo) para total/duplicados.
  const catEfectivo = useMemo(() => {
    const l = { ...cat.lineas }
    const sumar = (src) => { for (const k of Object.keys(src || {})) { const ex = Object.keys(l).find((x) => norm(x) === norm(k)) || k; const set = new Set((l[ex] || []).map(norm)); l[ex] = [...(l[ex] || [])]; for (const v of src[k]) if (!set.has(norm(v))) { l[ex].push(v); set.add(norm(v)) } } }
    sumar(empresaLineas); sumar(nuevas)
    return { ...cat, lineas: l }
  }, [cat, empresaLineas, nuevas])

  const lineasTotales = useMemo(() => marcaSel ? lineasDe(marcaSel, catEfectivo) : [], [catEfectivo, marcaSel])

  // Líneas propias de la marca elegida, con su origen (para poder quitarlas del lugar correcto).
  const propias = useMemo(() => {
    if (!marcaSel) return []
    return [
      ...lineasBucket(cat.lineas, marcaSel).map((v) => ({ v, origen: 'global' })),
      ...lineasBucket(empresaLineas, marcaSel).map((v) => ({ v, origen: 'empresa' })),
      ...lineasBucket(nuevas, marcaSel).map((v) => ({ v, origen: 'nueva' })),
    ]
  }, [cat, empresaLineas, nuevas, marcaSel])

  const yaExiste = (lista, valor) => lista.some((x) => norm(x) === norm(valor))

  function agregarLinea() {
    const v = compactarLinea(nuevaLinea.trim()); if (!v || !marcaSel) return
    if (yaExiste(lineasTotales, v)) { setNuevaLinea(''); return }
    setNuevas((n) => {
      const mk = Object.keys(n).find((k) => norm(k) === norm(marcaSel)) || marcaSel
      return { ...n, [mk]: [...(n[mk] || []), v] }
    })
    setNuevaLinea('')
  }

  function quitarLinea(v, origen) {
    const quitarDe = (obj) => {
      const o = { ...obj }; const mk = Object.keys(o).find((k) => norm(k) === norm(marcaSel))
      if (mk) { o[mk] = (o[mk] || []).filter((x) => x !== v); if (!o[mk].length) delete o[mk] }
      return o
    }
    if (origen === 'nueva') { setNuevas((n) => quitarDe(n)); return }
    if (origen === 'empresa') {
      setCat((c) => ({ ...c, porEmpresa: { ...c.porEmpresa, [empresaId]: { lineas: quitarDe(empresaLineas) } } }))
      return
    }
    setCat((c) => ({ ...c, lineas: quitarDe(c.lineas) }))   // global
  }

  const hayNuevas = Object.values(nuevas).some((a) => a.length)

  // Construye el blob final metiendo las líneas nuevas en el destino elegido.
  function construirBlob(destino) {
    const sumar = (base, extra) => {
      const out = { ...base }
      for (const k of Object.keys(extra || {})) {
        const ex = Object.keys(out).find((x) => norm(x) === norm(k)) || k
        const set = new Set((out[ex] || []).map(norm)); out[ex] = [...(out[ex] || [])]
        for (const v of extra[k]) if (!set.has(norm(v))) { out[ex].push(v); set.add(norm(v)) }
      }
      return out
    }
    if (destino === 'empresa' && empresaId) {
      const prev = cat.porEmpresa?.[empresaId]?.lineas || {}
      return { ...cat, porEmpresa: { ...cat.porEmpresa, [empresaId]: { lineas: sumar(prev, nuevas) } } }
    }
    return { ...cat, lineas: sumar(cat.lineas, nuevas) }   // todas
  }

  async function persistir(destino) {
    setPreguntarScope(false); setGuardando(true); setAviso('')
    try {
      const blob = construirBlob(destino)
      const r = await saveCatalogoVeh(blob)
      setCat({ porEmpresa: {}, ...blob }); setNuevas({})
      const alcance = destino === 'empresa' ? `solo para ${empresa?.nombre || 'esta empresa'}` : 'para todas las empresas'
      setAviso(r?.nube
        ? `✅ Guardado. Las nuevas líneas quedaron disponibles ${alcance}.`
        : `✅ Guardado en este dispositivo (${alcance}). Para que lo vean TODOS, falta correr una vez el paso de Supabase (archivo supabase/catalogo_vehiculos.sql).`)
      onSaved && onSaved(blob)
    } catch {
      setAviso('⚠️ No se pudo guardar. Intenta de nuevo.')
    } finally { setGuardando(false) }
  }

  function guardar() {
    // Si hay líneas nuevas y estás dentro de una empresa, pregunta el alcance.
    if (hayNuevas && empresaId) { setPreguntarScope(true); return }
    persistir('todas')
  }

  const onEnter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn() } }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6 print:hidden">
      <div className="card w-full max-w-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">Líneas por marca</h2>
            <p className="mt-1 text-sm text-ink-soft">Agrega las líneas que falten para cada marca. Se suman a las que ya trae la plataforma. Al guardar, te preguntaremos si van para <b>todas las empresas</b> o <b>solo para esta</b>.</p>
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
                  {propias.length === 0
                    ? <span className="text-xs text-ink-faint">Aún no has agregado líneas propias a esta marca.</span>
                    : propias.map(({ v, origen }) => (
                      <span key={`${origen}-${v}`} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${origen === 'empresa' ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-brand-200 bg-brand-50 text-brand-700'}`}>
                        {v}{origen === 'empresa' ? ' · solo esta empresa' : origen === 'nueva' ? ' · nueva' : ''}
                        <button type="button" onClick={() => quitarLinea(v, origen)} title="Quitar" aria-label="Quitar"
                          className="grid h-4 w-4 place-items-center rounded-full bg-ink-faint/20 text-ink-soft hover:bg-coral-500 hover:text-white">✕</button>
                      </span>
                    ))}
                </div>
              </div>
            )}

            {aviso && <p className="rounded-xl bg-cloud px-3 py-2 text-sm font-semibold text-ink">{aviso}</p>}

            {/* Pregunta de alcance al guardar */}
            {preguntarScope ? (
              <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4">
                <p className="text-sm font-bold text-ink">¿Dónde quieres que queden las líneas nuevas?</p>
                <p className="mt-1 text-xs text-ink-soft">Las agregaste mientras trabajabas en <b>{empresa?.nombre}</b>.</p>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <button type="button" className="btn-ghost" onClick={() => setPreguntarScope(false)}>Cancelar</button>
                  <button type="button" className="btn-ghost" disabled={guardando} onClick={() => persistir('empresa')}>Solo para {empresa?.nombre || 'esta empresa'}</button>
                  <button type="button" className="btn-primary" disabled={guardando} onClick={() => persistir('todas')}>Para todas las empresas</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-cloud-line pt-4">
                <button type="button" className="btn-ghost" onClick={onClose}>Cerrar</button>
                <button type="button" className="btn-primary" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
