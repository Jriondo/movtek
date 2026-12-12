import { useEffect, useState } from 'react'
import { TIPOS_DOC_VEHICULO, docTipoLabel, listDocsVehiculo, listDocsPendientes, crearDocVehiculo, aprobarDocVehiculo, rechazarDocVehiculo, deleteDocVehiculo, fechaLocalISO, listVehiculos } from '../lib/db'
import { subirDocumentoVehiculo } from '../lib/storage'
import { descargarHojaVidaPdf } from '../lib/hojaVidaPdf'
import EscanearModal from './EscanearModal'

const leerDataUrl = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file) })
const fmt = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''
const estadoPill = (e) => e === 'aprobado' ? 'bg-mint-500/15 text-mint-600' : e === 'rechazado' ? 'bg-coral-400/15 text-coral-500' : 'bg-amber-400/20 text-amber-700'
const estadoTxt = (e) => e === 'aprobado' ? '✓ Aprobado' : e === 'rechazado' ? '✕ Rechazado' : '• Pendiente'

// Hoja de vida de un vehículo: documentos vigentes, subir (admin), e historial (bitácora).
export default function HojaVidaVehiculo({ empresa, vehiculo, puedeGestionar, esAdmin, revisor, onClose, onCambiarVehiculo }) {
  const [docs, setDocs] = useState([])
  // Buscador de placa para cambiar de vehículo sin cerrar la hoja de vida.
  const [flota, setFlota] = useState([])
  const [buscaPlaca, setBuscaPlaca] = useState('')
  const [abiertoPlaca, setAbiertoPlaca] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [tipo, setTipo] = useState('soat')
  const [subiendo, setSubiendo] = useState(false)
  const [generando, setGenerando] = useState(false)
  const [msg, setMsg] = useState('')
  const [elegir, setElegir] = useState(false)      // ¿mostrar el selector de documentos a descargar?
  const [sel, setSel] = useState(() => new Set())  // ids de documentos elegidos para el PDF
  const [escanear, setEscanear] = useState(false)  // escáner de cámara (foto → PDF)

  const def = TIPOS_DOC_VEHICULO.find((t) => t.tipo === tipo) || {}
  // Documentos aprobados (con archivo) que se pueden incluir en el PDF.
  const aprobados = docs.filter((d) => d.estado === 'aprobado' && d.archivo_url)
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  async function borrarDoc(d) {
    if (!confirm(`¿Eliminar este documento (${docTipoLabel(d.tipo)})? No se puede deshacer.`)) return
    await deleteDocVehiculo(d.id).catch(() => {})
    cargar()
  }

  async function descargar() {
    const elegidos = docs.filter((d) => sel.has(d.id))
    if (!elegidos.length) { setMsg('Elige al menos un documento para descargar.'); return }
    setGenerando(true); setMsg('')
    try { await descargarHojaVidaPdf(empresa, vehiculo, elegidos); setElegir(false) }
    catch (e) { setMsg('No se pudo generar el PDF: ' + (e?.message || '')) }
    setGenerando(false)
  }

  async function cargar() {
    setCargando(true)
    const lista = await listDocsVehiculo({ empresaId: empresa?.id, vehiculoId: vehiculo.id }).catch(() => [])
    setDocs(lista)
    // Por defecto se eligen los documentos VIGENTES (aprobados y actuales).
    setSel(new Set(lista.filter((d) => d.vigente && d.estado === 'aprobado').map((d) => d.id)))
    setCargando(false)
  }
  useEffect(() => { cargar() }, [vehiculo?.id])

  // Carga la flota (una vez por empresa) para el buscador de placa.
  useEffect(() => {
    if (!onCambiarVehiculo) return
    listVehiculos({ empresaId: empresa?.id }).then((vs) => setFlota(vs || [])).catch(() => {})
  }, [empresa?.id, onCambiarVehiculo])

  // Opciones del buscador: ordenadas por placa y filtradas por lo que se escribe.
  const qPlaca = buscaPlaca.trim().toUpperCase().replace(/[\s-]/g, '')
  const opcionesPlaca = [...flota]
    .sort((a, b) => String(a.placa || '').localeCompare(String(b.placa || ''), 'es', { sensitivity: 'base', numeric: true }))
    .filter((v) => !qPlaca || String(v.placa || '').toUpperCase().replace(/[\s-]/g, '').includes(qPlaca))

  const vigentes = {}
  docs.filter((d) => d.vigente && d.estado === 'aprobado').forEach((d) => { vigentes[d.tipo] = d })
  const foto = vigentes.foto

  // Guarda un documento a partir de un dataURL (archivo elegido o escaneado con la cámara).
  async function guardarDataUrl(dataUrl, fmtReal) {
    setSubiendo(true); setMsg('')
    try {
      const url = await subirDocumentoVehiculo(dataUrl, empresa?.id)
      await crearDocVehiculo({
        empresa_id: empresa?.id, vehiculo_id: vehiculo.id, placa: vehiculo.placa, tipo,
        archivo_url: url, formato: fmtReal, vence: null,
        estado: 'aprobado', subido_por: revisor, subido_rol: 'admin', revisado_por: revisor,
      })
      setMsg('✅ Documento subido y aprobado.'); cargar()
    } catch (x) { setMsg('No se pudo subir: ' + (x?.message || '')) }
    setSubiendo(false)
  }
  async function subir(e) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    const esPdf = /pdf$/i.test(file.type)
    if (def.formato === 'pdf' && !esPdf) { setMsg('Este documento debe ser PDF. Si tienes el papel, usa “Escanear”.'); return }
    if (def.formato === 'img' && esPdf) { setMsg('La foto debe ser PNG o JPG.'); return }
    // 'libre' (p. ej. Preventiva): acepta PDF o foto; se guarda el formato real del archivo.
    const fmtReal = def.formato === 'libre' ? (esPdf ? 'pdf' : 'img') : def.formato
    await guardarDataUrl(await leerDataUrl(file), fmtReal)
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-extrabold text-ink">🚗 Hoja de vida — {vehiculo.placa}</h2>
            <p className="text-xs text-ink-soft">{[vehiculo.marca, vehiculo.linea, vehiculo.modelo].filter(Boolean).join(' ')}</p>
            {/* Buscador para cambiar de vehículo sin cerrar la hoja de vida. */}
            {onCambiarVehiculo && flota.length > 1 && (
              <div className="relative mt-2 max-w-xs">
                <input
                  className="input uppercase !py-1.5 text-sm"
                  value={buscaPlaca}
                  autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} name="buscar_placa_hv"
                  onChange={(e) => { setBuscaPlaca(e.target.value); setAbiertoPlaca(true) }}
                  onFocus={() => { setAbiertoPlaca(true); setBuscaPlaca('') }}
                  onBlur={() => setTimeout(() => setAbiertoPlaca(false), 150)}
                  placeholder="🔍 Cambiar de vehículo (placa)…"
                />
                {abiertoPlaca && (
                  <div className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-cloud-line bg-white py-1 shadow-card">
                    {opcionesPlaca.map((v) => (
                      <button key={v.id} type="button"
                        onMouseDown={() => { onCambiarVehiculo(v); setBuscaPlaca(''); setAbiertoPlaca(false) }}
                        className={`block w-full px-3 py-2 text-left text-sm hover:bg-cloud ${String(v.id) === String(vehiculo.id) ? 'bg-brand-50 font-bold text-brand-600' : 'text-ink'}`}>
                        <span className="uppercase">{v.placa || '—'}</span> · {v.marca || ''} {v.linea || ''}{v.estado === 'inactivo' ? ' (inactivo)' : ''}
                      </button>
                    ))}
                    {opcionesPlaca.length === 0 && <p className="px-3 py-2 text-sm text-ink-faint">Ninguna placa coincide.</p>}
                  </div>
                )}
              </div>
            )}
          </div>
          <button onClick={() => setElegir((v) => !v)} className="btn-primary flex-none !px-3 !py-1.5 text-xs">📥 Descargar PDF</button>
        </div>

        {/* Selector: qué documentos incluir en el PDF */}
        {elegir && (
          <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
            <p className="text-sm font-bold text-ink">¿Qué documentos incluir en el PDF?</p>
            <p className="text-xs text-ink-faint">La hoja con los datos del vehículo siempre va incluida.</p>
            <div className="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
              {aprobados.length === 0 ? (
                <p className="text-xs text-ink-soft">Aún no hay documentos cargados para incluir.</p>
              ) : aprobados.map((d) => (
                <label key={d.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white">
                  <input type="checkbox" checked={sel.has(d.id)} onChange={() => toggleSel(d.id)} className="h-4 w-4 flex-none accent-brand-500" />
                  <span className="min-w-0 flex-1 truncate">
                    <b>{docTipoLabel(d.tipo)}</b>
                    <span className="text-ink-faint"> · {fmt(d.created_at)}{d.vigente ? '' : ' · historial'}</span>
                  </span>
                  <span className="flex-none text-xs text-ink-faint">{d.formato === 'img' ? '🖼️' : '📄'}</span>
                </label>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button onClick={() => setSel(new Set(aprobados.map((d) => d.id)))} className="btn-ghost !px-3 !py-1 text-xs">Todos</button>
              <button onClick={() => setSel(new Set())} className="btn-ghost !px-3 !py-1 text-xs">Ninguno</button>
              <button onClick={descargar} disabled={generando || sel.size === 0} className="btn-primary ml-auto !px-3 !py-1.5 text-xs">{generando ? 'Generando…' : `📥 Descargar (${sel.size})`}</button>
            </div>
          </div>
        )}

        {/* Documentos vigentes */}
        <p className="mt-4 text-xs font-bold uppercase tracking-wide text-ink-faint">Documentos vigentes</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {TIPOS_DOC_VEHICULO.map((t) => {
            const d = vigentes[t.tipo]
            return (
              <div key={t.tipo} className="flex items-center justify-between gap-2 rounded-xl border border-cloud-line p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{t.label}</p>
                  {d ? <p className="text-xs text-mint-600">✓ Cargado</p> : <p className="text-xs text-coral-500">Falta</p>}
                </div>
                {d
                  ? <a href={d.archivo_url} target="_blank" rel="noreferrer" className="flex-none rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-600">{d.formato === 'img' ? '🖼️ Ver' : '📄 Ver'}</a>
                  : <span className="flex-none text-xs text-ink-faint">—</span>}
              </div>
            )
          })}
        </div>

        {/* Subir (admin / operativo) */}
        {puedeGestionar && (
          <div className="mt-4 rounded-xl border border-cloud-line p-3">
            <p className="text-sm font-bold text-ink">Subir / actualizar documento</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <label className="label">Tipo</label>
                <select className="input mt-1" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                  {TIPOS_DOC_VEHICULO.map((t) => <option key={t.tipo} value={t.tipo}>{t.label}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="btn-primary cursor-pointer whitespace-nowrap text-center">
                  {subiendo ? 'Subiendo…' : (def.formato === 'img' ? '🖼️ Subir foto' : def.formato === 'libre' ? '📎 Subir archivo' : '📄 Subir PDF')}
                  <input type="file" className="hidden" accept={def.formato === 'img' ? 'image/png,image/jpeg' : def.formato === 'libre' ? 'application/pdf,image/png,image/jpeg' : 'application/pdf'} onChange={subir} disabled={subiendo} />
                </label>
                {def.formato !== 'img' && <button type="button" onClick={() => setEscanear(true)} disabled={subiendo} className="btn-ghost whitespace-nowrap">📷 Escanear</button>}
              </div>
            </div>
            <p className="mt-1 text-xs text-ink-faint">Lo que subes queda <b>aprobado</b> y reemplaza al anterior (el viejo pasa al historial).</p>
          </div>
        )}

        {msg && <p className={`mt-3 rounded-xl px-4 py-2 text-sm font-medium ${msg.startsWith('✅') ? 'bg-mint-500/15 text-mint-600' : 'bg-coral-400/15 text-coral-500'}`}>{msg}</p>}

        {/* Historial / bitácora */}
        <p className="mt-5 text-xs font-bold uppercase tracking-wide text-ink-faint">Historial del vehículo</p>
        {cargando ? <p className="mt-2 text-sm text-ink-faint">Cargando…</p> : docs.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">Aún no hay documentos cargados.</p>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            {TIPOS_DOC_VEHICULO.filter((t) => docs.some((d) => d.tipo === t.tipo)).map((t) => {
              const lista = docs.filter((d) => d.tipo === t.tipo).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
              return (
                <div key={t.tipo} className="rounded-xl border border-cloud-line">
                  <p className="border-b border-cloud-line px-3 py-2 text-sm font-bold text-ink">{t.label} <span className="text-xs font-normal text-ink-faint">({lista.length})</span></p>
                  <div className="divide-y divide-cloud-line">
                    {lista.map((d) => (
                      <div key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                        <span className={`pill ${estadoPill(d.estado)}`}>{estadoTxt(d.estado)}</span>
                        {d.vigente && d.estado === 'aprobado' && <span className="pill bg-brand-50 text-brand-600">Vigente</span>}
                        <a href={d.archivo_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-600">{d.formato === 'img' ? '🖼️ Ver' : '📄 Ver'}</a>
                        {esAdmin && <button onClick={() => borrarDoc(d)} title="Eliminar documento (solo superadministrador)" className="text-xs font-bold text-coral-500">🗑️</button>}
                        <span className="ml-auto text-xs text-ink-faint">{d.subido_por || '—'} · {fmt(d.created_at)}</span>
                        {d.estado === 'rechazado' && d.motivo_rechazo && <p className="w-full text-xs text-coral-500">Motivo: {d.motivo_rechazo}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="mt-4 flex">
          <button onClick={onClose} className="btn-ghost ml-auto">Cerrar</button>
        </div>
      </div>
      {escanear && <EscanearModal onClose={() => setEscanear(false)} onReady={(pdf) => { setEscanear(false); guardarDataUrl(pdf, 'pdf') }} />}
    </div>
  )
}

// Cola de revisión: documentos PENDIENTES que subieron propietarios/conductores.
export function DocsPendientes({ empresa, revisor, onCambio }) {
  const [docs, setDocs] = useState([])
  const [busyId, setBusyId] = useState('')

  async function cargar() { setDocs(await listDocsPendientes({ empresaId: empresa?.id }).catch(() => [])) }
  useEffect(() => { cargar() }, [empresa?.id])

  async function aprobar(d) {
    // La fecha de vencimiento la indica quien sube el documento, así que
    // aquí solo se aprueba directamente (sin volver a preguntarla).
    setBusyId(d.id)
    await aprobarDocVehiculo({ ...d, vence: d.vence || null }, revisor).catch(() => {})
    setBusyId(''); cargar(); onCambio?.()
  }
  async function rechazar(d) {
    const motivo = prompt(`Motivo del rechazo de ${docTipoLabel(d.tipo)} (${d.placa}):`)
    if (motivo == null) return
    if (!motivo.trim()) { alert('Debes escribir el motivo del rechazo.'); return }
    setBusyId(d.id)
    await rechazarDocVehiculo(d, motivo.trim(), revisor).catch(() => {})
    setBusyId(''); cargar(); onCambio?.()
  }

  if (!docs.length) return null
  return (
    <div className="card border-2 border-amber-300 p-4">
      <p className="font-display text-sm font-bold text-ink">📥 Documentos por revisar ({docs.length})</p>
      <p className="text-xs text-ink-soft">Subidos por propietarios o conductores. Revísalos y apruébalos o recházalos.</p>
      <div className="mt-3 flex flex-col gap-2">
        {docs.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-cloud-line p-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink">{d.placa} · {docTipoLabel(d.tipo)}</p>
              <p className="text-xs text-ink-soft">{d.subido_por || '—'} · {fmt(d.created_at)}{d.vence ? ` · vence ${fmt(d.vence)}` : ''}</p>
            </div>
            <a href={d.archivo_url} target="_blank" rel="noreferrer" className="rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-600">{d.formato === 'img' ? '🖼️ Ver' : '📄 Ver'}</a>
            <div className="ml-auto flex gap-2">
              <button onClick={() => aprobar(d)} disabled={busyId === d.id} className="rounded-lg bg-mint-500 px-3 py-1.5 text-xs font-bold text-white">✓ Aprobar</button>
              <button onClick={() => rechazar(d)} disabled={busyId === d.id} className="rounded-lg border border-coral-400 px-3 py-1.5 text-xs font-bold text-coral-500">✕ Rechazar</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
