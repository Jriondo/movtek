import { useEffect, useState } from 'react'
import {
  tiposDocEntidad, docTipoLabelEntidad, fechaLocalISO,
  listDocsEntidad, crearDocEntidad, aprobarDocEntidad, rechazarDocEntidad, deleteDocEntidad,
} from '../lib/db'
import { subirDocumentoEntidad } from '../lib/storage'
import EscanearModal from './EscanearModal'

const leerDataUrl = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file) })
const fmt = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''
const estadoPill = (e) => e === 'aprobado' ? 'bg-mint-500/15 text-mint-600' : e === 'rechazado' ? 'bg-coral-400/15 text-coral-500' : 'bg-amber-400/20 text-amber-700'
const estadoTxt = (e) => e === 'aprobado' ? '✓ Aprobado' : e === 'rechazado' ? '✕ Rechazado' : '• Pendiente'

// Panel de documentos de una entidad (cliente / transportadora / conductor).
// puedeSubir: admin/operativo/propietario. puedeAprobar: admin/operativo (aprueban pendientes).
export default function DocumentosEntidad({ empresa, entidad, entidadId, titulo, nombreRef, puedeSubir, puedeAprobar, esAdmin, revisor, subidoRol = 'admin', onClose }) {
  const refNombre = nombreRef
  const tipos = tiposDocEntidad(entidad)
  const [docs, setDocs] = useState([])
  const [cargando, setCargando] = useState(true)
  const [tipo, setTipo] = useState(tipos[0]?.tipo || '')
  const [vence, setVence] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const [escanear, setEscanear] = useState(false)
  const [msg, setMsg] = useState('')
  const [busyId, setBusyId] = useState('')
  const def = tipos.find((t) => t.tipo === tipo) || {}

  async function cargar() {
    setCargando(true)
    setDocs(await listDocsEntidad({ empresaId: empresa?.id, entidad, entidadId }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargar() }, [entidad, entidadId])

  const vigentes = {}
  docs.filter((d) => d.vigente && d.estado === 'aprobado').forEach((d) => { vigentes[d.tipo] = d })
  const pendientes = docs.filter((d) => d.estado === 'pendiente')

  async function guardarArchivo(dataUrl) {
    // La fecha de vencimiento es OPCIONAL: si no la ponen, el documento se sube igual.
    setSubiendo(true); setMsg('')
    try {
      const url = await subirDocumentoEntidad(dataUrl, empresa?.id, entidad)
      await crearDocEntidad({
        empresa_id: empresa?.id, entidad, entidad_id: entidadId, ref: refNombre || titulo || '',
        tipo, archivo_url: url, formato: /application\/pdf/.test(dataUrl.slice(0, 40)) ? 'pdf' : 'img',
        vence: def.vence ? (vence || null) : null,
        estado: puedeAprobar ? 'aprobado' : 'pendiente',
        subido_por: revisor, subido_rol: subidoRol,
        ...(puedeAprobar ? { revisado_por: revisor } : {}),
      })
      setMsg(puedeAprobar ? '✅ Documento subido.' : '✅ Documento enviado. Queda pendiente de aprobación.')
      setVence(''); cargar()
    } catch (x) { setMsg('No se pudo subir: ' + (x?.message || '')) }
    setSubiendo(false)
  }
  async function subirArchivo(e) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    const esPdf = /pdf$/i.test(file.type)
    if (def.formato === 'pdf' && !esPdf) { setMsg('Este documento debe ser PDF. Si tienes una foto, usa “Escanear”.'); return }
    await guardarArchivo(await leerDataUrl(file))
  }

  async function aprobar(d) { setBusyId(d.id); await aprobarDocEntidad(d, revisor).catch(() => {}); setBusyId(''); cargar() }
  async function rechazar(d) {
    const motivo = prompt(`Motivo del rechazo de ${docTipoLabelEntidad(entidad, d.tipo)}:`)
    if (motivo == null) return
    if (!motivo.trim()) { alert('Debes escribir el motivo del rechazo.'); return }
    setBusyId(d.id); await rechazarDocEntidad(d, motivo.trim(), revisor).catch(() => {}); setBusyId(''); cargar()
  }
  async function borrar(d) {
    if (!confirm(`¿Eliminar este documento (${docTipoLabelEntidad(entidad, d.tipo)})? No se puede deshacer.`)) return
    await deleteDocEntidad(d.id).catch(() => {}); cargar()
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">📄 Documentos — {titulo || refNombre}</h2>

        {/* Vigentes */}
        <p className="mt-4 text-xs font-bold uppercase tracking-wide text-ink-faint">Documentos vigentes</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {tipos.map((t) => {
            const d = vigentes[t.tipo]
            const vencido = d?.vence && String(d.vence) < fechaLocalISO()
            return (
              <div key={t.tipo} className="flex items-center justify-between gap-2 rounded-xl border border-cloud-line p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{t.label}</p>
                  {d
                    ? <p className={`text-xs ${vencido ? 'text-coral-500' : 'text-mint-600'}`}>{vencido ? `Vencido ${fmt(d.vence)}` : (d.vence ? `Vence ${fmt(d.vence)}` : '✓ Cargado')}</p>
                    : <p className="text-xs text-coral-500">Falta</p>}
                </div>
                {d
                  ? <a href={d.archivo_url} target="_blank" rel="noreferrer" className="flex-none rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-600">{d.formato === 'img' ? '🖼️ Ver' : '📄 Ver'}</a>
                  : <span className="flex-none text-xs text-ink-faint">—</span>}
              </div>
            )
          })}
        </div>

        {/* Subir */}
        {puedeSubir && (
          <div className="mt-4 rounded-xl border border-cloud-line p-3">
            <p className="text-sm font-bold text-ink">Subir / actualizar documento</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label">Tipo</label>
                <select className="input mt-1" value={tipo} onChange={(e) => { setTipo(e.target.value); setVence('') }}>
                  {tipos.map((t) => <option key={t.tipo} value={t.tipo}>{t.label}</option>)}
                </select>
              </div>
              {def.vence && (
                <div>
                  <label className="label">Vence <span className="font-normal text-ink-faint">(opcional)</span></label>
                  <input type="date" className="input mt-1" value={vence} onChange={(e) => setVence(e.target.value)} />
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="btn-primary cursor-pointer whitespace-nowrap text-center">
                {subiendo ? 'Subiendo…' : '📄 Subir PDF'}
                <input type="file" className="hidden" accept="application/pdf" onChange={subirArchivo} disabled={subiendo} />
              </label>
              <button onClick={() => setEscanear(true)} disabled={subiendo} className="btn-ghost whitespace-nowrap">📷 Escanear con cámara</button>
            </div>
            <p className="mt-1 text-xs text-ink-faint">
              {puedeAprobar ? 'Lo que subes queda aprobado y reemplaza al anterior (el viejo pasa al historial).' : 'Lo que subes queda pendiente hasta que el administrador lo apruebe.'}
            </p>
          </div>
        )}

        {msg && <p className={`mt-3 rounded-xl px-4 py-2 text-sm font-medium ${msg.startsWith('✅') ? 'bg-mint-500/15 text-mint-600' : 'bg-coral-400/15 text-coral-500'}`}>{msg}</p>}

        {/* Pendientes por aprobar */}
        {puedeAprobar && pendientes.length > 0 && (
          <div className="mt-4 rounded-xl border-2 border-amber-300 p-3">
            <p className="text-sm font-bold text-ink">📥 Por revisar ({pendientes.length})</p>
            <div className="mt-2 flex flex-col gap-2">
              {pendientes.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-cloud-line p-2.5 text-sm">
                  <span className="font-bold text-ink">{docTipoLabelEntidad(entidad, d.tipo)}</span>
                  <a href={d.archivo_url} target="_blank" rel="noreferrer" className="rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-600">{d.formato === 'img' ? '🖼️ Ver' : '📄 Ver'}</a>
                  <span className="text-xs text-ink-faint">{d.subido_por || '—'} · {fmt(d.created_at)}</span>
                  <div className="ml-auto flex gap-2">
                    <button onClick={() => aprobar(d)} disabled={busyId === d.id} className="rounded-lg bg-mint-500 px-3 py-1 text-xs font-bold text-white">✓ Aprobar</button>
                    <button onClick={() => rechazar(d)} disabled={busyId === d.id} className="rounded-lg border border-coral-400 px-3 py-1 text-xs font-bold text-coral-500">✕ Rechazar</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Historial */}
        <p className="mt-5 text-xs font-bold uppercase tracking-wide text-ink-faint">Historial</p>
        {cargando ? <p className="mt-2 text-sm text-ink-faint">Cargando…</p> : docs.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">Aún no hay documentos cargados.</p>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            {tipos.filter((t) => docs.some((d) => d.tipo === t.tipo)).map((t) => {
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
                        {esAdmin && <button onClick={() => borrar(d)} title="Eliminar (solo superadministrador)" className="text-xs font-bold text-coral-500">🗑️</button>}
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
      {escanear && <EscanearModal onClose={() => setEscanear(false)} onReady={(pdf) => { setEscanear(false); guardarArchivo(pdf) }} />}
    </div>
  )
}
