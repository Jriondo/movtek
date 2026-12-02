import { useEffect, useMemo, useState } from 'react'
import {
  listMantPlan, saveMantPlan, deleteMantPlan, listVehiculos, fechaLocalISO,
  getMantPreguntas, saveMantPreguntas, MANT_PREGUNTAS_DEFAULT, propietarioTieneVehiculo,
} from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'

const TIPOS = ['Preventivo', 'Correctivo']
const ESTADOS_F = [['abierto', 'Pendientes / abiertos'], ['cerrado', 'Cerrados'], ['todos', 'Todos']]
const DIAS_COR = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES_COR = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
function fechaCorta(iso) {
  if (!iso) return '—'
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return iso
  const dt = new Date(y, m - 1, d)
  return `${DIAS_COR[dt.getDay()]}, ${String(d).padStart(2, '0')} ${MESES_COR[m - 1]} ${y}`
}
function resultadoInfo(r) {
  if (r.resultado === 'realizado') return { txt: '✓ Realizado', cls: 'bg-mint-500/15 text-mint-600' }
  if (r.resultado === 'no_realizado') return { txt: '✕ No se realizó', cls: 'bg-coral-400/15 text-coral-500' }
  if (r.resultado === 'aplazado') return { txt: '⏳ Aplazado', cls: 'bg-amber-400/20 text-amber-700' }
  return { txt: '• Pendiente', cls: 'bg-cloud text-ink-soft' }
}

export default function PlanMantenimiento() {
  const { empresa } = useEmpresa() || {}
  const { esAdmin, esPropietario, propietarioId, rol } = useAuth()
  const puedeGestionar = esAdmin || rol === 'admin_empresa' || rol === 'operativo'
  const puedeEditarPreguntas = esAdmin || rol === 'admin_empresa'

  const [vehiculos, setVehiculos] = useState([])
  const [rows, setRows] = useState([])
  const [cargando, setCargando] = useState(true)
  const [estadoF, setEstadoF] = useState('abierto')
  const [q, setQ] = useState('')
  const [modal, setModal] = useState(null)       // mantenimiento a crear/editar
  const [modalPreg, setModalPreg] = useState(false)

  async function cargarVeh() {
    let vs = await listVehiculos({ empresaId: empresa?.id }).catch(() => [])
    if (esPropietario && propietarioId) vs = vs.filter((v) => propietarioTieneVehiculo(v, propietarioId))
    setVehiculos(vs.filter((v) => v.estado !== 'inactivo'))
  }
  async function cargar() {
    setCargando(true)
    setRows(await listMantPlan({ empresaId: empresa?.id }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargarVeh() }, [empresa?.id])
  useEffect(() => { cargar() }, [empresa?.id])

  const filtrados = useMemo(() => {
    let base = rows
    if (esPropietario && propietarioId) {
      const placas = new Set(vehiculos.map((v) => (v.placa || '').toUpperCase()))
      base = base.filter((r) => placas.has((r.placa || '').toUpperCase()))
    }
    if (estadoF !== 'todos') base = base.filter((r) => (r.estado_caso || 'abierto') === estadoF)
    const t = q.trim().toLowerCase()
    if (t) base = base.filter((r) => [r.placa, r.descripcion, r.tipo, r.responsable].some((x) => (x || '').toLowerCase().includes(t)))
    return [...base].sort((a, b) => (a.fecha_programada || '').localeCompare(b.fecha_programada || ''))
  }, [rows, estadoF, q, esPropietario, propietarioId, vehiculos])

  async function borrar(r) {
    if (!confirm('¿Eliminar este mantenimiento?')) return
    await deleteMantPlan(r.id); cargar()
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-extrabold text-ink">🔧 Plan de mantenimiento</h1>
        <div className="flex flex-wrap gap-2">
          {puedeEditarPreguntas && <button onClick={() => setModalPreg(true)} className="btn-ghost">📝 Preguntas</button>}
          {puedeGestionar && <button onClick={() => setModal({})} className="btn-primary">+ Mantenimiento</button>}
        </div>
      </div>

      {/* Filtros */}
      <div className="card flex flex-wrap items-center gap-3 p-3">
        <div className="flex flex-wrap gap-2">
          {ESTADOS_F.map(([v, l]) => (
            <button key={v} onClick={() => setEstadoF(v)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${estadoF === v ? 'bg-brand-500 text-white shadow-glow' : 'bg-cloud text-ink-soft hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <input className="input ml-auto w-auto flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar placa, descripción, responsable…" />
        <span className="text-sm text-ink-soft">{filtrados.length}</span>
      </div>

      {cargando ? <p className="text-ink-faint">Cargando…</p> : (
        <div className="flex flex-col gap-3">
          {filtrados.map((r) => {
            const info = resultadoInfo(r)
            const cerrado = (r.estado_caso || 'abierto') === 'cerrado'
            return (
              <div key={r.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink-soft">{fechaCorta(r.fecha_programada)} · {r.tipo || '—'}{cerrado ? ' · cerrado' : ''}</p>
                    <h3 className="truncate font-display text-lg font-extrabold text-ink">{r.placa || 'Equipo'}</h3>
                    {r.descripcion && <p className="text-sm text-ink-soft">{r.descripcion}</p>}
                    {r.responsable && <p className="text-xs text-ink-faint">Responsable: {r.responsable}</p>}
                    {r.resultado && r.resultado !== 'realizado' && r.motivo && <p className="mt-1 text-xs text-amber-700">Motivo: {r.motivo}</p>}
                    {r.resultado === 'realizado' && r.fecha_ejecucion && <p className="mt-1 text-xs text-mint-600">Ejecutado el {r.fecha_ejecucion}</p>}
                    {Array.isArray(r.evidencias) && r.evidencias.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        {r.evidencias.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 hover:underline">📎 Evidencia {i + 1}</a>)}
                      </div>
                    )}
                  </div>
                  <span className={`pill flex-none ${info.cls}`}>{info.txt}</span>
                </div>
                {puedeGestionar && (
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setModal(r)} className="flex-1 rounded-xl bg-brand-500 py-2 text-sm font-bold text-white hover:bg-brand-600">✎ Editar</button>
                    <button onClick={() => borrar(r)} className="flex-1 rounded-xl border border-coral-400 py-2 text-sm font-bold text-coral-500 hover:bg-coral-400/10">✕ Eliminar</button>
                  </div>
                )}
              </div>
            )
          })}
          {filtrados.length === 0 && (
            <div className="card p-8 text-center text-ink-soft">
              {puedeGestionar ? 'Sin mantenimientos en este filtro. Usa "+ Mantenimiento" para programar uno.' : 'No hay mantenimientos en este filtro.'}
            </div>
          )}
        </div>
      )}

      {modal && <ModalMant empresa={empresa} base={modal} vehiculos={vehiculos} onClose={() => setModal(null)} onSaved={() => { setModal(null); cargar() }} />}
      {modalPreg && <ModalPreguntas empresa={empresa} onClose={() => setModalPreg(false)} />}
    </div>
  )
}

// ---------- Crear / editar un mantenimiento por hacer ----------
function ModalMant({ empresa, base, vehiculos, onClose, onSaved }) {
  const [f, setF] = useState({
    id: base.id, placa: base.placa || '', vehiculo_id: base.vehiculo_id || '',
    tipo: base.tipo || 'Preventivo', fecha_programada: base.fecha_programada || fechaLocalISO(),
    descripcion: base.descripcion || '', responsable: base.responsable || '',
    estado_caso: base.estado_caso || 'abierto', resultado: base.resultado || '',
  })
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }))
  const [busy, setBusy] = useState(false)
  function elegirPlaca(placa) {
    const v = vehiculos.find((x) => (x.placa || '') === placa)
    setF((o) => ({ ...o, placa, vehiculo_id: v?.id || '' }))
  }
  async function guardar() {
    if (!f.placa) { alert('Elige el vehículo (placa).'); return }
    if (!f.fecha_programada) { alert('Indica la fecha programada.'); return }
    setBusy(true)
    await saveMantPlan({ ...f, empresa_id: empresa?.id }).catch((e) => alert('No se pudo guardar. ' + (e?.message || '')))
    setBusy(false); onSaved()
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[88vh] w-full max-w-md overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{base.id ? 'Editar mantenimiento' : 'Nuevo mantenimiento'}</h2>
        <div className="mt-3 flex flex-col gap-3">
          <div><label className="label">Vehículo (placa)</label>
            <select className="input mt-1" value={f.placa} onChange={(e) => elegirPlaca(e.target.value)}>
              <option value="">Selecciona…</option>
              {vehiculos.map((v) => <option key={v.id} value={v.placa}>{v.placa}{v.numero_interno ? ` · Móvil ${v.numero_interno}` : ''}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Tipo</label>
              <select className="input mt-1" value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select>
            </div>
            <div><label className="label">Fecha programada</label>
              <input type="date" className="input mt-1" value={f.fecha_programada} onChange={(e) => set('fecha_programada', e.target.value)} />
            </div>
          </div>
          <div><label className="label">Descripción</label>
            <textarea className="input mt-1 h-20" value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} placeholder="Qué se debe hacer (ej. cambio de aceite, revisión de frenos…)" />
          </div>
          <div><label className="label">Responsable (opcional)</label>
            <input className="input mt-1" value={f.responsable} onChange={(e) => set('responsable', e.target.value)} placeholder="Nombre de quien debe hacerlo" />
          </div>
          {base.id && (
            <p className="rounded-lg bg-cloud px-3 py-2 text-xs text-ink-soft">
              Estado del caso: <b className="text-ink">{(f.estado_caso || 'abierto') === 'cerrado' ? 'Cerrado' : 'Abierto'}</b>. El resultado (realizado / no se realizó / aplazado) lo registra el personal de mantenimiento desde su app.
            </p>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={guardar} disabled={busy} className="btn-primary">{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// ---------- Editor de preguntas del formulario de mantenimiento ----------
const TIPOS_PREG = [['text', 'Texto corto'], ['area', 'Texto largo'], ['date', 'Fecha'], ['choice', 'Una opción'], ['multi', 'Varias opciones']]
const CUANDO = [['', 'Siempre'], ['P', 'Solo preventivo'], ['C', 'Solo correctivo']]

function ModalPreguntas({ empresa, onClose }) {
  const [preg, setPreg] = useState([])
  const [cargando, setCargando] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    getMantPreguntas(empresa?.id).then((p) => { setPreg(p); setCargando(false) }).catch(() => { setPreg([...MANT_PREGUNTAS_DEFAULT]); setCargando(false) })
  }, [empresa?.id])

  const upd = (i, k, v) => setPreg((o) => o.map((q, idx) => idx === i ? { ...q, [k]: v } : q))
  const mover = (i, d) => setPreg((o) => { const a = [...o]; const j = i + d; if (j < 0 || j >= a.length) return o;[a[i], a[j]] = [a[j], a[i]]; return a })
  const quitar = (i) => setPreg((o) => o.filter((_, idx) => idx !== i))
  const agregar = () => setPreg((o) => [...o, { id: 'q' + Date.now().toString(36), s: 'General', t: '', type: 'text', when: '', opt: 0 }])
  const restaurar = () => { if (confirm('¿Restaurar las preguntas por defecto? Se perderán tus cambios.')) setPreg([...MANT_PREGUNTAS_DEFAULT]) }

  async function guardar() {
    setBusy(true); setMsg('')
    try { await saveMantPreguntas(empresa?.id, preg.filter((q) => (q.t || '').trim())); setMsg('✅ Preguntas guardadas.'); setTimeout(onClose, 700) }
    catch (e) { setMsg('No se pudo guardar. ' + (e?.message || '')) }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold text-ink">📝 Preguntas del mantenimiento</h2>
          <button onClick={restaurar} className="text-xs font-semibold text-brand-600 hover:underline">Restaurar por defecto</button>
        </div>
        <p className="mt-1 text-xs text-ink-soft">Lo que cambies aquí aplica solo a <b>{empresa?.nombre || 'esta empresa'}</b>. Las firmas se quitaron; la evidencia (foto/PDF) se pide aparte.</p>

        {cargando ? <p className="mt-4 text-ink-faint">Cargando…</p> : (
          <div className="mt-3 flex flex-col gap-3">
            {preg.map((qp, i) => (
              <div key={i} className="rounded-xl border border-cloud-line p-3">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <input className="input" value={qp.t || ''} onChange={(e) => upd(i, 't', e.target.value)} placeholder="Escribe la pregunta…" />
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <input className="input !py-1.5 text-xs" value={qp.s || ''} onChange={(e) => upd(i, 's', e.target.value)} placeholder="Sección" />
                      <select className="input !py-1.5 text-xs" value={qp.type || 'text'} onChange={(e) => upd(i, 'type', e.target.value)}>{TIPOS_PREG.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                      <select className="input !py-1.5 text-xs" value={qp.when || ''} onChange={(e) => upd(i, 'when', e.target.value)}>{CUANDO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft"><input type="checkbox" checked={!!qp.opt} onChange={(e) => upd(i, 'opt', e.target.checked ? 1 : 0)} /> Opcional</label>
                    </div>
                    {(qp.type === 'choice' || qp.type === 'multi') && (
                      <input className="input mt-2 !py-1.5 text-xs" value={(qp.opts || []).join(', ')} onChange={(e) => upd(i, 'opts', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} placeholder="Opciones separadas por coma" />
                    )}
                  </div>
                  <div className="flex flex-none flex-col gap-1">
                    <button onClick={() => mover(i, -1)} className="rounded-lg bg-cloud px-2 py-1 text-xs" title="Subir">▲</button>
                    <button onClick={() => mover(i, 1)} className="rounded-lg bg-cloud px-2 py-1 text-xs" title="Bajar">▼</button>
                    <button onClick={() => quitar(i)} className="rounded-lg bg-coral-400/15 px-2 py-1 text-xs text-coral-500" title="Quitar">✕</button>
                  </div>
                </div>
              </div>
            ))}
            <button onClick={agregar} className="btn-ghost">+ Agregar pregunta</button>
          </div>
        )}

        {msg && <p className={`mt-3 rounded-xl px-4 py-2.5 text-sm font-medium ${msg.startsWith('✅') ? 'bg-mint-500/15 text-mint-600' : 'bg-coral-400/15 text-coral-500'}`}>{msg}</p>}
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cerrar</button>
          <button onClick={guardar} disabled={busy} className="btn-primary">{busy ? 'Guardando…' : '💾 Guardar preguntas'}</button>
        </div>
      </div>
    </div>
  )
}
