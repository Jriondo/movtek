import { useEffect, useState } from 'react'
import { TIPOS_DOC_VEHICULO, docTipoLabel, listDocsVehiculo, listDocsPendientes, crearDocVehiculo, aprobarDocVehiculo, rechazarDocVehiculo, deleteDocVehiculo, fechaLocalISO } from '../lib/db'
import { subirDocumentoVehiculo } from '../lib/storage'
import { descargarHojaVidaPdf } from '../lib/hojaVidaPdf'

const leerDataUrl = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file) })
const fmt = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''
const estadoPill = (e) => e === 'aprobado' ? 'bg-mint-500/15 text-mint-600' : e === 'rechazado' ? 'bg-coral-400/15 text-coral-500' : 'bg-amber-400/20 text-amber-700'
const estadoTxt = (e) => e === 'aprobado' ? '✓ Aprobado' : e === 'rechazado' ? '✕ Rechazado' : '• Pendiente'

// Hoja de vida de un vehículo: documentos vigentes, subir (admin), e historial (bitácora).
export default function HojaVidaVehiculo({ empresa, vehiculo, puedeGestionar, esAdmin, revisor, onClose }) {
  const [docs, setDocs] = useState([])
  const [cargando, setCargando] = useState(true)
  const [tipo, setTipo] = useState('soat')
  const [vence, setVence] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const [generando, setGenerando] = useState(false)
  const [msg, setMsg] = useState('')

  const def = TIPOS_DOC_VEHICULO.find((t) => t.tipo === tipo) || {}

  async function borrarDoc(d) {
    if (!confirm(`¿Eliminar este documento (${docTipoLabel(d.tipo)})? No se puede deshacer.`)) return
    await deleteDocVehiculo(d.id).catch(() => {})
    cargar()
  }

  async function descargar() {
    setGenerando(true); setMsg('')
    try { await descargarHojaVidaPdf(empresa, vehiculo, docs) }
    catch (e) { setMsg('No se pudo generar el PDF: ' + (e?.message || '')) }
    setGenerando(false)
  }

  async function cargar() {
    setCargando(true)
    setDocs(await listDocsVehiculo({ empresaId: empresa?.id, vehiculoId: vehiculo.id }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargar() }, [vehiculo?.id])

  const vigentes = {}
  docs.filter((d) => d.vigente && d.estado === 'aprobado').forEach((d) => { vigentes[d.tipo] = d })
  const foto = vigentes.foto

  async function subir(e) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    const esPdf = /pdf$/i.test(file.type)
    if (def.formato === 'pdf' && !esPdf) { setMsg('Este documento debe ser PDF.'); return }
    if (def.formato === 'img' && esPdf) { setMsg('La foto debe ser PNG o JPG.'); return }
    if (def.vence && !vence) { setMsg('Indica la fecha de vencimiento.'); return }
    setSubiendo(true); setMsg('')
    try {
      const url = await subirDocumentoVehiculo(await leerDataUrl(file), empresa?.id)
      await crearDocVehiculo({
        empresa_id: empresa?.id, vehiculo_id: vehiculo.id, placa: vehiculo.placa, tipo,
        archivo_url: url, formato: def.formato, vence: def.vence ? vence : null,
        estado: 'aprobado', subido_por: revisor, subido_rol: 'admin', revisado_por: revisor,
      })
      setVence(''); setMsg('✅ Documento subido y aprobado.'); cargar()
    } catch (x) { setMsg('No se pudo subir: ' + (x?.message || '')) }
    setSubiendo(false)
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">🚗 Hoja de vida — {vehiculo.placa}</h2>
            <p className="text-xs text-ink-soft">{[vehiculo.marca, vehiculo.linea, vehiculo.modelo].filter(Boolean).join(' ')}</p>
          </div>
          <div className="flex flex-none flex-col items-end gap-2">
            {foto && <a href={foto.archivo_url} target="_blank" rel="noreferrer"><img src={foto.archivo_url} alt="Vehículo" className="h-16 w-24 rounded-lg object-cover" /></a>}
            <button onClick={descargar} disabled={generando} className="btn-primary !px-3 !py-1.5 text-xs">{generando ? 'Generando…' : '📥 Descargar PDF'}</button>
          </div>
        </div>

        {/* Documentos vigentes */}
        <p className="mt-4 text-xs font-bold uppercase tracking-wide text-ink-faint">Documentos vigentes</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {TIPOS_DOC_VEHICULO.map((t) => {
            const d = vigentes[t.tipo]
            return (
              <div key={t.tipo} className="flex items-center justify-between gap-2 rounded-xl border border-cloud-line p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{t.label}</p>
                  {d ? <p className="text-xs text-ink-soft">{d.vence ? `Vence ${fmt(d.vence)}` : 'Al día'}</p> : <p className="text-xs text-coral-500">Falta</p>}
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
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
              <div>
                <label className="label">Tipo</label>
                <select className="input mt-1" value={tipo} onChange={(e) => { setTipo(e.target.value); setVence('') }}>
                  {TIPOS_DOC_VEHICULO.map((t) => <option key={t.tipo} value={t.tipo}>{t.label}</option>)}
                </select>
              </div>
              {def.vence && (
                <div><label className="label">Vence</label><input type="date" className="input mt-1" value={vence} onChange={(e) => setVence(e.target.value)} /></div>
              )}
              <label className="btn-primary cursor-pointer whitespace-nowrap text-center">
                {subiendo ? 'Subiendo…' : (def.formato === 'img' ? '🖼️ Subir foto' : '📄 Subir PDF')}
                <input type="file" className="hidden" accept={def.formato === 'img' ? 'image/png,image/jpeg' : 'application/pdf'} onChange={subir} disabled={subiendo} />
              </label>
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
                        {d.vence && <span className="text-xs text-ink-soft">Vence {fmt(d.vence)}</span>}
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
    const def = TIPOS_DOC_VEHICULO.find((t) => t.tipo === d.tipo)
    let vence = d.vence || null
    if (def?.vence && !vence) {
      const r = prompt(`Fecha de vencimiento de ${docTipoLabel(d.tipo)} (${d.placa}).\nFormato AAAA-MM-DD (deja vacío si no aplica):`)
      if (r && /^\d{4}-\d{2}-\d{2}$/.test(r.trim())) vence = r.trim()
    }
    setBusyId(d.id)
    await aprobarDocVehiculo({ ...d, vence }, revisor).catch(() => {})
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
              <p className="text-xs text-ink-soft">{d.subido_por || '—'}{d.vence ? ` · vence ${fmt(d.vence)}` : ''} · {fmt(d.created_at)}</p>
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
