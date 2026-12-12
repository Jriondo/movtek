import { useEffect, useState } from 'react'
import { TIPOS_DOC_VEHICULO, docTipoLabel, listDocsDeVehiculos, crearDocVehiculo } from '../../lib/db'
import { subirDocumentoVehiculo } from '../../lib/storage'
import EscanearModal from '../../components/EscanearModal'

const leerDataUrl = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file) })
const fmt = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''

// Módulo "Documentos" de la app (propietario / conductor): subir documentos del vehículo y ver su estado.
export default function DocumentosApp({ empresa, vehiculos = [], usuario = '', rol = '', primary = '#16a34a', onBack }) {
  const [sel, setSel] = useState(vehiculos.length === 1 ? String(vehiculos[0].id) : '')
  const [tipo, setTipo] = useState('soat')
  const [vence, setVence] = useState('')
  const [docs, setDocs] = useState([])
  const [subiendo, setSubiendo] = useState(false)
  const [escanear, setEscanear] = useState(false)
  const [msg, setMsg] = useState('')

  const def = TIPOS_DOC_VEHICULO.find((t) => t.tipo === tipo) || {}

  async function cargar() {
    const ids = vehiculos.map((v) => v.id)
    setDocs(await listDocsDeVehiculos({ empresaId: empresa?.id, vehiculoIds: ids }).catch(() => []))
  }
  useEffect(() => { cargar() }, [empresa?.id])

  // Guarda un documento desde un dataURL (archivo elegido o escaneado con la cámara).
  async function guardarDataUrl(dataUrl, fmtReal) {
    if (!sel) { setMsg('Elige el vehículo.'); return }
    // La fecha de vencimiento es OPCIONAL: si no la ponen, el documento se sube igual.
    const v = vehiculos.find((x) => String(x.id) === String(sel))
    setSubiendo(true); setMsg('')
    try {
      const url = await subirDocumentoVehiculo(dataUrl, empresa?.id)
      await crearDocVehiculo({
        empresa_id: empresa?.id, vehiculo_id: v.id, placa: v.placa, tipo,
        archivo_url: url, formato: fmtReal, vence: def.vence ? (vence || null) : null,
        estado: 'pendiente', subido_por: usuario, subido_rol: rol,
      })
      setMsg('✅ Documento enviado. Queda pendiente de aprobación.'); setVence(''); cargar()
    } catch (x) { setMsg('No se pudo enviar: ' + (x?.message || '')) }
    setSubiendo(false)
  }
  async function subir(e) {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    if (!sel) { setMsg('Elige el vehículo.'); return }
    const esPdf = /pdf$/i.test(file.type)
    if (def.formato === 'pdf' && !esPdf) { setMsg('Este documento debe ser PDF. Si tienes el papel, usa “Escanear”.'); return }
    if (def.formato === 'img' && esPdf) { setMsg('La foto debe ser PNG o JPG.'); return }
    // Para 'libre' (ej. Foto) se guarda el formato REAL del archivo (pdf o img).
    const fmtReal = def.formato === 'libre' ? (esPdf ? 'pdf' : 'img') : def.formato
    await guardarDataUrl(await leerDataUrl(file), fmtReal)
  }

  const estadoInfo = (d) => d.estado === 'aprobado'
    ? { t: '✓ Aprobado', c: 'bg-mint-500/15 text-mint-600' }
    : d.estado === 'rechazado' ? { t: '✕ Rechazado', c: 'bg-coral-400/15 text-coral-500' }
      : { t: '• Pendiente', c: 'bg-amber-400/20 text-amber-700' }

  return (
    <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <div className="mx-auto max-w-xl px-4 py-5">
        <button onClick={onBack} className="mb-3 text-sm font-semibold" style={{ color: 'var(--app-text-soft)' }}>← Volver</button>
        <h1 className="font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>📄 Documentos</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>Sube los documentos del vehículo. Quedan pendientes hasta que la empresa los apruebe.</p>

        {vehiculos.length === 0 ? (
          <p className="mt-4 rounded-xl px-4 py-3 text-sm" style={{ background: '#2a1414', color: '#f5a3a3' }}>No tienes vehículos asignados.</p>
        ) : (
          <div className="card mt-4 p-4">
            {vehiculos.length > 1 && (
              <div className="mb-3"><label className="label">Vehículo</label>
                <select className="input mt-1" value={sel} onChange={(e) => setSel(e.target.value)}>
                  <option value="">Selecciona…</option>
                  {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.placa}</option>)}
                </select>
              </div>
            )}
            <label className="label">Tipo de documento</label>
            <select className="input mt-1" value={tipo} onChange={(e) => { setTipo(e.target.value); setVence('') }}>
              {TIPOS_DOC_VEHICULO.map((t) => <option key={t.tipo} value={t.tipo}>{t.label}</option>)}
            </select>
            {def.vence && (
              <div className="mt-3">
                <label className="label">Fecha de vencimiento <span style={{ color: 'var(--app-text-soft)', fontWeight: 400 }}>(opcional)</span></label>
                <input type="date" className="input mt-1" value={vence} onChange={(e) => setVence(e.target.value)} />
                <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>Si la conoces, ponla (ej. hasta cuándo está vigente el SOAT). Si no, puedes subir el documento igual.</p>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="btn-primary block flex-1 cursor-pointer text-center">
                {subiendo ? 'Enviando…' : (def.formato === 'img' ? '🖼️ Elegir foto' : def.formato === 'libre' ? '📎 Elegir archivo' : '📄 Elegir PDF')}
                <input type="file" className="hidden" accept={def.formato === 'img' ? 'image/png,image/jpeg' : def.formato === 'libre' ? 'application/pdf,image/png,image/jpeg' : 'application/pdf'} capture={def.formato === 'img' ? 'environment' : undefined} onChange={subir} disabled={subiendo} />
              </label>
              {def.formato !== 'img' && <button type="button" onClick={() => { if (!sel) { setMsg('Elige el vehículo.'); return } setEscanear(true) }} disabled={subiendo} className="btn-ghost flex-1">📷 Escanear</button>}
            </div>
            {msg && <p className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${msg.startsWith('✅') ? 'bg-mint-500/15 text-mint-600' : 'bg-coral-400/15 text-coral-500'}`}>{msg}</p>}
          </div>
        )}

        {/* Mis documentos y su estado */}
        <p className="mt-5 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--app-text-soft)' }}>Mis documentos</p>
        <div className="mt-2 flex flex-col gap-2">
          {docs.map((d) => {
            const info = estadoInfo(d)
            return (
              <div key={d.id} className="card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold" style={{ color: 'var(--app-text)' }}>{d.placa} · {docTipoLabel(d.tipo)}</span>
                  <span className={`pill ${info.c}`}>{info.t}</span>
                  <a href={d.archivo_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-600">Ver</a>
                  <span className="ml-auto text-xs" style={{ color: 'var(--app-text-soft)' }}>{fmt(d.created_at)}</span>
                </div>
                {d.vence && <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>Vence: {fmt(d.vence)}</p>}
                {d.estado === 'rechazado' && (
                  <p className="mt-1 text-xs text-coral-500">Rechazado: {d.motivo_rechazo || 'sin motivo'}. Debes subir uno nuevo.</p>
                )}
                {d.estado === 'aprobado' && <p className="mt-1 text-xs text-mint-600">Vigente</p>}
              </div>
            )
          })}
          {docs.length === 0 && <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Aún no has subido documentos.</p>}
        </div>
      </div>
      {escanear && <EscanearModal onClose={() => setEscanear(false)} onReady={(pdf) => { setEscanear(false); guardarDataUrl(pdf, 'pdf') }} />}
    </div>
  )
}
