import { useEffect, useMemo, useState } from 'react'
import {
  listMantPlan, saveMantPlan, deleteMantPlan, listVehiculos, fechaLocalISO,
  getMantPreguntas, saveMantPreguntas, MANT_PREGUNTAS_DEFAULT, propietarioTieneVehiculo,
  notificarMantenimientoNuevo, getMantVencNotas, saveMantVencNota,
} from '../lib/db'
import { activarPushUsuario } from '../lib/push'
import { subirEvidenciaMant } from '../lib/storage'
import { descargarExcel } from '../lib/excel'
import BotonExcel from '../components/BotonExcel'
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

// ---- Vencimientos de documentos del vehículo → mantenimientos "por realizar" (automáticos) ----
const DOCS_VENC = [
  { campo: 'fecha_venc_soat', etq: 'SOAT' },
  { campo: 'fecha_venc_tecnomecanica', etq: 'Tecnomecánica' },
  { campo: 'fecha_venc_toperacion', etq: 'Tarjeta de operación' },
  { campo: 'fecha_venc_rcc_rce', etq: 'RCC / RCE' },
  { campo: 'fecha_venc_preventiva', etq: 'Revisión preventiva' },
]
const VENC_DIAS_AVISO = 60   // se muestran desde 60 días antes (y los que ya están vencidos)
function diasHasta(iso) {
  const f = String(iso || '').slice(0, 10)
  if (!f) return null
  const [y, m, d] = f.split('-').map(Number)
  if (!y || !m || !d) return null
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  return Math.round((new Date(y, m - 1, d) - hoy) / 86400000)
}
function vencPill(dias) {
  if (dias == null) return { cls: 'bg-cloud text-ink-soft', txt: 'Por realizar' }
  if (dias < 0) return { cls: 'bg-coral-400/15 text-coral-500', txt: `Vencido hace ${Math.abs(dias)} día${Math.abs(dias) === 1 ? '' : 's'}` }
  if (dias === 0) return { cls: 'bg-coral-400/15 text-coral-500', txt: 'Vence hoy' }
  if (dias <= 15) return { cls: 'bg-amber-400/20 text-amber-700', txt: `Faltan ${dias} día${dias === 1 ? '' : 's'}` }
  return { cls: 'bg-brand-50 text-brand-600', txt: `Faltan ${dias} días` }
}
const fFechaCortaVenc = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/')
// Genera las tarjetas automáticas a partir de los vencimientos de cada vehículo activo.
export function derivarVencimientos(vehiculos, rowsReales, notas = {}) {
  const reales = rowsReales || []
  const out = []
  for (const v of (vehiculos || [])) {
    if ((v.estado || 'activo') === 'inactivo') continue
    for (const { campo, etq } of DOCS_VENC) {
      const fecha = v[campo]
      if (!fecha) continue
      const dias = diasHasta(fecha)
      if (dias == null || dias > VENC_DIAS_AVISO) continue   // aún está lejos: todavía no se lista
      // ¿Ya hay un mantenimiento abierto para este documento de este vehículo? → no duplicar.
      const yaProgramado = reales.some((r) =>
        (r.estado_caso || 'abierto') !== 'cerrado' &&
        String(r.vehiculo_id || '') === String(v.id || '') &&
        (r.descripcion || '').toLowerCase().includes(etq.toLowerCase()))
      if (yaProgramado) continue
      // Nota de mantenimiento (se actualizó / se aplazó). Solo vale si es para ESTA fecha del
      // documento: si la fecha real del documento cambió, la nota queda obsoleta y se ignora.
      const n = (notas || {})[`${v.id}:${campo}`]
      const nota = (n && String(n.fechaDoc || '').slice(0, 10) === String(fecha).slice(0, 10)) ? n : null
      out.push({
        id: `venc:${v.id}:${campo}`, virtual: true, origen_venc: campo, etq,
        vehiculo_id: v.id, placa: v.placa || '', numero_interno: v.numero_interno || '',
        tipo: 'Preventivo', fecha_programada: String(fecha).slice(0, 10),
        descripcion: `Renovar ${etq} — vence ${fFechaCortaVenc(fecha)}`,
        estado_caso: 'abierto', resultado: '', dias, nota,
      })
    }
  }
  return out
}

// ¿La fecha del mantenimiento cae en el periodo elegido? (compara por texto AAAA-MM-DD)
export function dentroPeriodo(fecha, periodo, ref) {
  const f = String(fecha || '').slice(0, 10)
  if (!f) return false
  if (periodo === 'dia') return f === ref
  if (periodo === 'mes') return f.slice(0, 7) === ref       // ref = AAAA-MM
  if (periodo === 'anio') return f.slice(0, 4) === String(ref) // ref = AAAA
  if (periodo === 'semana') {                                 // ref = AAAA-MM-DD (lunes a domingo)
    const d = new Date(ref + 'T12:00:00')
    if (isNaN(d.getTime())) return false
    const dow = (d.getDay() + 6) % 7
    const lunes = new Date(d); lunes.setDate(d.getDate() - dow)
    const domingo = new Date(lunes); domingo.setDate(lunes.getDate() + 6)
    const iso = (x) => x.toISOString().slice(0, 10)
    return f >= iso(lunes) && f <= iso(domingo)
  }
  return true
}

// --- Costos: formato con puntos de mil y total automático ---
const MONEY_IDS = ['cmo', 'crp', 'ivav']   // mano de obra, repuestos, valor IVA
const soloDigitos = (s) => String(s ?? '').replace(/\D/g, '')
const fmtMiles = (s) => { const d = soloDigitos(s); return d ? Number(d).toLocaleString('es-CO') : '' }
const numVal = (s) => { const d = soloDigitos(s); return d ? parseInt(d, 10) : 0 }

export default function PlanMantenimiento() {
  const { empresa } = useEmpresa() || {}
  const { esAdmin, esPropietario, esMantenimiento, propietarioId, rol, user, nombreUsuario } = useAuth()
  const puedeGestionar = esAdmin || rol === 'admin_empresa' || rol === 'operativo'
  const puedeRegistrar = true  // cualquiera que vea el módulo puede registrar uno ya hecho
  const puedeEditarPreguntas = esAdmin || rol === 'admin_empresa'

  const [vehiculos, setVehiculos] = useState([])
  const [preguntas, setPreguntas] = useState([])
  const [rows, setRows] = useState([])
  const [cargando, setCargando] = useState(true)
  const [estadoF, setEstadoF] = useState('abierto')
  const [q, setQ] = useState('')
  const [incluirVenc, setIncluirVenc] = useState(true)   // mostrar vencimientos de documentos como "por realizar"
  const [periodo, setPeriodo] = useState('todas')   // todas | dia | semana | mes | anio | rango
  const [fechaRef, setFechaRef] = useState('')       // referencia (o fecha de inicio en "rango")
  const [fechaFin, setFechaFin] = useState('')       // fecha final (solo en "rango")

  // Al cambiar de periodo, propone una fecha por defecto (hoy / este mes / este año).
  function cambiarPeriodo(p) {
    setPeriodo(p)
    const hoy = fechaLocalISO()
    if (p === 'dia' || p === 'semana') { setFechaRef(hoy); setFechaFin('') }
    else if (p === 'mes') { setFechaRef(hoy.slice(0, 7)); setFechaFin('') }
    else if (p === 'anio') { setFechaRef(hoy.slice(0, 4)); setFechaFin('') }
    else if (p === 'rango') { setFechaRef(hoy); setFechaFin(hoy) }
    else { setFechaRef(''); setFechaFin('') }
  }
  const [modal, setModal] = useState(null)       // mantenimiento a crear/editar
  const [modalPreg, setModalPreg] = useState(false)
  const [accion, setAccion] = useState(null)     // { r, tipo:'realizado'|'no_realizado'|'aplazado' }
  const [avisoPush, setAvisoPush] = useState('') // estado del botón "Activar avisos" (mantenimiento)
  const [vencNotas, setVencNotas] = useState({}) // notas de vencimientos (actualizó/aplazó)
  const [notaModal, setNotaModal] = useState(null) // { r, estado } al marcar un vencimiento

  async function activarAvisos() {
    setAvisoPush('⏳ Activando avisos…')
    const r = await activarPushUsuario({ empresa, email: user?.email }).catch(() => ({ ok: false }))
    if (r?.ok) setAvisoPush('✅ Avisos activados. Te llegará una notificación cuando haya un mantenimiento nuevo.')
    else if (r?.motivo === 'sin-permiso') setAvisoPush('⚠️ Permiso bloqueado. Activa las notificaciones de este sitio en tu navegador y vuelve a intentar.')
    else setAvisoPush('⚠️ No se pudo activar. ' + (r?.motivo || ''))
  }

  async function cargarVeh() {
    let vs = await listVehiculos({ empresaId: empresa?.id }).catch(() => [])
    if (esPropietario && propietarioId) vs = vs.filter((v) => propietarioTieneVehiculo(v, propietarioId))
    setVehiculos(vs.filter((v) => v.estado !== 'inactivo'))
  }
  async function cargar() {
    setCargando(true)
    setRows(await listMantPlan({ empresaId: empresa?.id }).catch(() => []))
    setVencNotas(await getMantVencNotas(empresa?.id).catch(() => ({})))
    setCargando(false)
  }
  useEffect(() => { cargarVeh() }, [empresa?.id])
  useEffect(() => { cargar() }, [empresa?.id])

  // Guarda el estado del vencimiento (se actualizó / se aplazó) con su motivo; compartido para todos.
  async function guardarNotaVenc(r, estado, motivo) {
    const res = await saveMantVencNota({ empresaId: empresa?.id, vehiculoId: r.vehiculo_id, campo: r.origen_venc, estado, motivo, por: nombreUsuario || 'Administrador', fechaDoc: r.fecha_programada }).catch(() => null)
    if (res?.notas) setVencNotas(res.notas)
    setNotaModal(null)
  }
  useEffect(() => { getMantPreguntas(empresa?.id).then(setPreguntas).catch(() => setPreguntas([])) }, [empresa?.id])

  // Exporta a Excel los mantenimientos filtrados (con el detalle de las respuestas).
  function exportarExcel() {
    if (!filtrados.length) { alert('No hay mantenimientos para exportar en este filtro.'); return }
    const detalle = (r) => {
      const resp = (r.respuestas && typeof r.respuestas === 'object') ? r.respuestas : {}
      return preguntas.filter((qp) => { const v = resp[qp.id]; return v != null && v !== '' && !(Array.isArray(v) && !v.length) })
        .map((qp) => { let v = resp[qp.id]; if (Array.isArray(v)) v = v.map((x) => x === 'Otro' && resp[qp.id + '__otro'] ? `Otro: ${resp[qp.id + '__otro']}` : x).join(', '); return `${qp.t}: ${v}` }).join(' | ')
    }
    const resTxt = (r) => r.resultado === 'realizado' ? 'Realizado' : r.resultado === 'no_realizado' ? 'No se realizó' : r.resultado === 'aplazado' ? 'Aplazado' : 'Pendiente'
    const fFecha = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''
    // Historial de aplazamientos: todas las fechas anteriores con su motivo, en orden.
    const histAplazos = (r) => {
      const h = Array.isArray(r.historial_aplazos) ? r.historial_aplazos : []
      return h.map((x, i) => `${i + 1}) ${fFecha(x.fecha_anterior) || '—'} — ${x.motivo || 'sin motivo'}${x.aplazado_el ? ` (aplazado el ${fFecha(x.aplazado_el)})` : ''}`).join('\n')
    }
    const numAplazos = (r) => (Array.isArray(r.historial_aplazos) ? r.historial_aplazos.length : 0)
    const cols = [
      { label: 'Fecha programada', get: (r) => r.fecha_programada || '' },
      { label: 'Placa', get: (r) => r.placa || '' },
      { label: 'Tipo', get: (r) => r.tipo || '' },
      { label: 'Descripción', get: (r) => r.descripcion || '' },
      { label: 'Estado', get: (r) => (r.estado_caso || 'abierto') === 'cerrado' ? 'Cerrado' : 'Abierto' },
      { label: 'Resultado', get: (r) => resTxt(r),
        color: (r) => r.resultado === 'no_realizado' ? 'FFDC2626' : (r.resultado === 'realizado' ? 'FF16A34A' : (r.resultado === 'aplazado' ? 'FFB45309' : null)) },
      { label: 'Fecha ejecución', get: (r) => r.fecha_ejecucion || '' },
      { label: 'Motivo', get: (r) => (r.resultado && r.resultado !== 'realizado') ? (r.motivo || '') : '' },
      { label: 'Veces aplazado', get: (r) => numAplazos(r) || '' },
      { label: 'Historial de aplazamientos (fecha anterior y motivo)', get: (r) => histAplazos(r) },
      { label: 'Responsable', get: (r) => r.responsable || '' },
      { label: 'Detalle', get: (r) => detalle(r) },
      { label: 'Evidencias', get: (r) => Array.isArray(r.evidencias) ? r.evidencias.join('  ') : '' },
    ]
    descargarExcel(`Ficha_mantenimiento_${fechaLocalISO()}`, cols, filtrados, `FICHA DE MANTENIMIENTO · ${empresa?.nombre || ''}`, { empresa })
  }

  // Vencimientos de documentos de los vehículos convertidos en tarjetas "por realizar".
  const virtuales = useMemo(() => derivarVencimientos(vehiculos, rows, vencNotas), [vehiculos, rows, vencNotas])

  const filtrados = useMemo(() => {
    let base = incluirVenc ? [...rows, ...virtuales] : rows
    if (esPropietario && propietarioId) {
      const placas = new Set(vehiculos.map((v) => (v.placa || '').toUpperCase()))
      base = base.filter((r) => placas.has((r.placa || '').toUpperCase()))
    }
    if (estadoF !== 'todos') base = base.filter((r) => (r.estado_caso || 'abierto') === estadoF)
    if (periodo === 'rango') {
      if (fechaRef || fechaFin) base = base.filter((r) => {
        const f = String(r.fecha_programada || '').slice(0, 10)
        if (!f) return false
        if (fechaRef && f < fechaRef) return false
        if (fechaFin && f > fechaFin) return false
        return true
      })
    } else if (periodo !== 'todas' && fechaRef) {
      base = base.filter((r) => dentroPeriodo(r.fecha_programada, periodo, fechaRef))
    }
    const t = q.trim().toLowerCase()
    if (t) base = base.filter((r) => [r.placa, r.descripcion, r.tipo, r.responsable].some((x) => (x || '').toLowerCase().includes(t)))
    return [...base].sort((a, b) => (a.fecha_programada || '').localeCompare(b.fecha_programada || ''))
  }, [rows, virtuales, incluirVenc, estadoF, q, periodo, fechaRef, fechaFin, esPropietario, propietarioId, vehiculos])

  // Abre el formulario de mantenimiento ya rellenado a partir de un vencimiento automático.
  function programarVenc(r) {
    setModal({ placa: r.placa, vehiculo_id: r.vehiculo_id, tipo: r.tipo || 'Preventivo', fecha_programada: r.fecha_programada, descripcion: r.descripcion })
  }

  async function borrar(r) {
    if (!confirm('¿Eliminar este mantenimiento?')) return
    await deleteMantPlan(r.id); cargar()
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-extrabold text-ink">🔧 Ficha de mantenimiento</h1>
        <div className="flex flex-wrap gap-2">
          {esMantenimiento && <button onClick={activarAvisos} className="btn-ghost" title="Recibir notificación cuando haya un mantenimiento nuevo">🔔 Activar avisos</button>}
          {puedeEditarPreguntas && <button onClick={() => setModalPreg(true)} className="btn-ghost">📝 Preguntas</button>}
          <BotonExcel onClick={exportarExcel}>Excel</BotonExcel>
          {puedeRegistrar && <button onClick={() => setAccion({ r: { fecha_programada: fechaLocalISO(), tipo: 'Preventivo' }, tipo: 'realizado', nuevo: true })} className="btn-accent" title="Un mantenimiento que pasó de repente, sin estar programado">✓ Registrar no programado</button>}
          {puedeGestionar && <button onClick={() => setModal({})} className="btn-primary" title="Programar un mantenimiento en el cronograma">+ Agendar mantenimiento</button>}
        </div>
      </div>
      {avisoPush && <p className="rounded-lg bg-cloud px-3 py-2 text-sm font-semibold text-ink-soft">{avisoPush}</p>}

      {/* Filtros */}
      <div className="card flex flex-wrap items-center gap-3 p-3">
        <div className="flex flex-wrap gap-2">
          {ESTADOS_F.map(([v, l]) => (
            <button key={v} onClick={() => setEstadoF(v)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${estadoF === v ? 'bg-brand-500 text-white shadow-glow' : 'bg-cloud text-ink-soft hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <input className="input w-full min-w-0 md:ml-auto md:w-auto md:flex-1" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar placa, descripción, responsable…" />
        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
          <select className="input w-auto" value={periodo} onChange={(e) => cambiarPeriodo(e.target.value)} title="Filtrar por fecha">
            <option value="todas">📅 Todas las fechas</option>
            <option value="dia">Día</option>
            <option value="semana">Semana</option>
            <option value="mes">Mes</option>
            <option value="anio">Año</option>
            <option value="rango">Rango de fechas</option>
          </select>
          {(periodo === 'dia' || periodo === 'semana') && (
            <input type="date" className="input w-auto" value={fechaRef} onChange={(e) => setFechaRef(e.target.value)} />
          )}
          {periodo === 'mes' && (
            <input type="month" className="input w-auto" value={fechaRef} onChange={(e) => setFechaRef(e.target.value)} />
          )}
          {periodo === 'anio' && (
            <input type="number" min="2000" max="2100" className="input w-24" value={fechaRef} onChange={(e) => setFechaRef(e.target.value)} placeholder="Año" />
          )}
          {periodo === 'rango' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-ink-soft">Desde</span>
              <input type="date" className="input w-auto" value={fechaRef} onChange={(e) => setFechaRef(e.target.value)} />
              <span className="text-xs font-semibold text-ink-soft">Hasta</span>
              <input type="date" className="input w-auto" value={fechaFin} min={fechaRef || undefined} onChange={(e) => setFechaFin(e.target.value)} />
            </div>
          )}
          {periodo !== 'todas' && (
            <button onClick={() => cambiarPeriodo('todas')} className="rounded-full bg-cloud px-3 py-1.5 text-xs font-bold text-ink-soft hover:text-ink" title="Quitar filtro de fecha">✕ Limpiar</button>
          )}
        </div>
        <label className="flex cursor-pointer select-none items-center gap-1.5 text-xs font-semibold text-ink-soft" title="Agrega automáticamente los vencimientos de SOAT, tecnomecánica, tarjeta de operación, etc. como mantenimientos por realizar">
          <input type="checkbox" checked={incluirVenc} onChange={(e) => setIncluirVenc(e.target.checked)} />
          📄 Vencimientos de documentos{incluirVenc && virtuales.length > 0 ? ` (${virtuales.length})` : ''}
        </label>
        <span className="text-sm font-bold text-ink-soft">{filtrados.length}</span>
      </div>

      {cargando ? <p className="text-ink-faint">Cargando…</p> : (
        <>
          {/* TARJETAS (celular) — con las acciones del personal */}
          <div className="flex flex-col gap-3 md:hidden">
            {filtrados.map((r) => {
              const info = r.virtual ? vencPill(r.dias) : resultadoInfo(r)
              const cerrado = (r.estado_caso || 'abierto') === 'cerrado'
              return (
                <div key={r.id} className={`card p-4${r.virtual ? ' border-l-4 border-l-brand-400' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink-soft">{fechaCorta(r.fecha_programada)} · {r.tipo || '—'}{cerrado ? ' · cerrado' : ''}</p>
                      <h3 className="truncate font-display text-lg font-extrabold text-ink">{r.placa || 'Equipo'}</h3>
                      {r.virtual && <span className="mt-0.5 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-600">📄 Vencimiento de documento (automático)</span>}
                      {r.descripcion && <p className="text-sm text-ink-soft">{r.descripcion}</p>}
                      {r.responsable && <p className="text-xs text-ink-faint">Responsable: {r.responsable}</p>}
                      {r.resultado && r.resultado !== 'realizado' && r.motivo && <p className="mt-1 text-xs text-amber-700">Motivo: {r.motivo}</p>}
                      {Array.isArray(r.historial_aplazos) && r.historial_aplazos.length > 0 && (
                        <div className="mt-1 rounded-lg bg-amber-400/10 px-2 py-1.5">
                          <p className="text-[11px] font-bold text-amber-700">⏳ Aplazado {r.historial_aplazos.length} {r.historial_aplazos.length === 1 ? 'vez' : 'veces'}</p>
                          {r.historial_aplazos.map((x, i) => (
                            <p key={i} className="text-[11px] text-amber-700/90">• {fechaCorta(x.fecha_anterior)} — {x.motivo || 'sin motivo'}</p>
                          ))}
                        </div>
                      )}
                      {r.resultado === 'realizado' && r.fecha_ejecucion && <p className="mt-1 text-xs text-mint-600">Ejecutado el {r.fecha_ejecucion}</p>}
                      {Array.isArray(r.evidencias) && r.evidencias.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-2 text-xs">
                          {r.evidencias.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 hover:underline">📎 Evidencia {i + 1}</a>)}
                        </div>
                      )}
                    </div>
                    <span className={`pill flex-none ${info.cls}`}>{info.txt}</span>
                  </div>
                  {r.virtual ? (
                    <div className="mt-3">
                      {r.nota && (
                        <div className={`rounded-lg px-3 py-2 text-xs ${r.nota.estado === 'actualizado' ? 'bg-mint-500/15 text-mint-700' : 'bg-amber-400/15 text-amber-700'}`}>
                          <b>{r.nota.estado === 'actualizado' ? '📄 Documento actualizado' : '⏳ Trámite aplazado'}</b>{r.nota.motivo ? ` — ${r.nota.motivo}` : ''}
                          <span className="block text-[11px] text-ink-faint">{r.nota.por ? `${r.nota.por} · ` : ''}{r.nota.fecha || ''}</span>
                        </div>
                      )}
                      {puedeGestionar && (
                        <>
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <button onClick={() => setNotaModal({ r, estado: 'actualizado' })} className="rounded-xl bg-brand-500 py-2 text-xs font-extrabold text-white hover:bg-brand-600">📄 Se actualizó</button>
                            <button onClick={() => setNotaModal({ r, estado: 'aplazado' })} className="rounded-xl border-2 border-brand-500 py-2 text-xs font-extrabold text-brand-600 hover:bg-brand-50">⏳ Se aplazó</button>
                          </div>
                          <div className="mt-1.5 flex items-center gap-3">
                            <button onClick={() => programarVenc(r)} className="text-xs font-bold text-brand-600 hover:underline">➕ Programar seguimiento</button>
                            {r.nota && <button onClick={() => guardarNotaVenc(r, '', '')} className="ml-auto text-xs font-bold text-ink-faint hover:text-ink">Quitar estado</button>}
                          </div>
                        </>
                      )}
                      {!r.nota && <p className="mt-1.5 text-[11px] text-ink-faint">Se agregó solo por el vencimiento del documento. Queda hasta que cambie la fecha real del documento.</p>}
                    </div>
                  ) : (
                  <>
                  {!cerrado && (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <button onClick={() => setAccion({ r, tipo: 'realizado' })} className="rounded-xl py-2 text-xs font-extrabold text-white" style={{ background: 'linear-gradient(135deg,#17d36f,#0e9488)' }}>✓ Se realizó</button>
                      <button onClick={() => setAccion({ r, tipo: 'no_realizado' })} className="rounded-xl border border-coral-400 py-2 text-xs font-extrabold text-coral-500 hover:bg-coral-400/10">✕ No se realizó</button>
                      <button onClick={() => setAccion({ r, tipo: 'aplazado' })} className="rounded-xl border border-amber-400 py-2 text-xs font-extrabold text-amber-700 hover:bg-amber-400/10">⏳ Se aplazó</button>
                    </div>
                  )}
                  {(() => {
                    const editar = puedeGestionar && !cerrado
                    if (!editar && !esAdmin) return cerrado ? <p className="mt-2 text-xs font-semibold text-ink-faint">🔒 Caso cerrado — no editable.</p> : null
                    return (
                      <div className="mt-2 flex gap-2">
                        {editar && <button onClick={() => setModal(r)} className="flex-1 rounded-xl bg-cloud py-2 text-sm font-bold text-ink-soft hover:text-ink">✎ Editar</button>}
                        {esAdmin && <button onClick={() => borrar(r)} title="Eliminar (solo superadministrador)" className="flex-none rounded-xl border border-coral-400 px-4 py-2 text-sm font-bold text-coral-500 hover:bg-coral-400/10">🗑️</button>}
                      </div>
                    )
                  })()}
                  </>
                  )}
                </div>
              )
            })}
            {filtrados.length === 0 && (
              <div className="card p-8 text-center text-ink-soft">
                {puedeGestionar ? 'Sin mantenimientos en este filtro. Usa "+ Agendar mantenimiento" para programar uno.' : 'No hay mantenimientos en este filtro.'}
              </div>
            )}
          </div>

          {/* TABLA de seguimiento (computador) */}
          <div className="hidden card overflow-x-auto p-0 md:block">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="bg-cloud text-left">
                  {['Fecha prog.', 'Placa', 'Tipo', 'Descripción', 'Estado', 'Resultado', 'F. ejecución', 'Motivo', 'Responsable', 'Evidencias', puedeGestionar ? '' : null].filter((x) => x !== null).map((h, i) => (
                    <th key={i} className="whitespace-nowrap px-3 py-2.5 font-bold text-ink">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((r) => {
                  const info = r.virtual ? vencPill(r.dias) : resultadoInfo(r)
                  const cerrado = (r.estado_caso || 'abierto') === 'cerrado'
                  return (
                    <tr key={r.id} className={`border-t border-cloud-line align-top hover:bg-cloud/50${r.virtual ? ' bg-brand-50/30' : ''}`}>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{r.fecha_programada || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-bold">{r.placa || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{r.tipo || '—'}</td>
                      <td className="px-3 py-2.5 max-w-[220px]">{r.descripcion || '—'}{r.virtual && <span className="ml-1 whitespace-nowrap rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-600">📄 automático</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{r.virtual ? (r.nota ? (r.nota.estado === 'actualizado' ? 'Actualizado' : 'Aplazado') : 'Por realizar') : (cerrado ? 'Cerrado' : 'Abierto')}</td>
                      <td className="whitespace-nowrap px-3 py-2.5"><span className={`pill ${info.cls}`}>{info.txt}</span></td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{r.fecha_ejecucion || '—'}</td>
                      <td className="px-3 py-2.5 max-w-[220px]">
                        {r.virtual
                          ? (r.nota
                              ? <span className={r.nota.estado === 'actualizado' ? 'text-mint-700' : 'text-amber-700'}><b>{r.nota.estado === 'actualizado' ? 'Documento actualizado' : 'Trámite aplazado'}</b>{r.nota.motivo ? ` — ${r.nota.motivo}` : ''}{r.nota.por ? <span className="block text-[11px] text-ink-faint">{r.nota.por} · {r.nota.fecha || ''}</span> : ''}</span>
                              : <span className="text-ink-faint">—</span>)
                          : <span>{(r.resultado && r.resultado !== 'realizado') ? (r.motivo || '—') : '—'}</span>}
                        {Array.isArray(r.historial_aplazos) && r.historial_aplazos.length > 0 && (
                          <div className="mt-1 border-t border-amber-400/30 pt-1">
                            <p className="text-[11px] font-bold text-amber-700">⏳ Aplazado {r.historial_aplazos.length} {r.historial_aplazos.length === 1 ? 'vez' : 'veces'}:</p>
                            {r.historial_aplazos.map((x, i) => (
                              <p key={i} className="text-[11px] text-amber-700/90">• {fechaCorta(x.fecha_anterior)} — {x.motivo || 'sin motivo'}</p>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">{r.responsable || '—'}</td>
                      <td className="px-3 py-2.5">
                        {Array.isArray(r.evidencias) && r.evidencias.length
                          ? r.evidencias.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" className="mr-2 font-semibold text-brand-600 hover:underline">📎{i + 1}</a>)
                          : <span className="text-ink-faint">—</span>}
                      </td>
                      {puedeGestionar && (
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          {(() => {
                            if (r.virtual) return (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex gap-1.5">
                                  <button onClick={() => setNotaModal({ r, estado: 'actualizado' })} className="rounded bg-brand-500 px-2 py-1 text-xs font-bold text-white hover:bg-brand-600" title="El documento ya se renovó/actualizó">📄 Actualizó</button>
                                  <button onClick={() => setNotaModal({ r, estado: 'aplazado' })} className="rounded border border-brand-500 px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50" title="El trámite se aplazó">⏳ Aplazó</button>
                                </div>
                                <button onClick={() => programarVenc(r)} className="text-xs font-bold text-brand-600" title="Programarlo como mantenimiento para hacerle seguimiento">➕ Programar</button>
                                {r.nota && <button onClick={() => guardarNotaVenc(r, '', '')} className="text-xs font-bold text-ink-faint hover:text-ink">Quitar estado</button>}
                              </div>
                            )
                            if (cerrado && !esAdmin) return <span className="text-ink-faint" title="Caso cerrado: no editable">🔒</span>
                            return <>
                              {!cerrado && <button onClick={() => setModal(r)} className="mr-2 font-bold text-brand-600">Editar</button>}
                              {esAdmin && <button onClick={() => borrar(r)} className="font-bold text-coral-500" title="Eliminar (solo superadministrador)">✕</button>}
                            </>
                          })()}
                        </td>
                      )}
                    </tr>
                  )
                })}
                {filtrados.length === 0 && <tr><td colSpan={11} className="px-3 py-8 text-center text-ink-soft">No hay mantenimientos en este filtro.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {modal && <ModalMant empresa={empresa} base={modal} vehiculos={vehiculos} onClose={() => setModal(null)} onSaved={() => { setModal(null); cargar() }} />}
      {modalPreg && <ModalPreguntas empresa={empresa} onClose={() => setModalPreg(false)} />}
      {accion && <ModalResultado empresa={empresa} accion={accion} vehiculos={vehiculos} onClose={() => setAccion(null)} onSaved={() => { setAccion(null); cargar() }} />}
      {notaModal && <ModalNotaVenc datos={notaModal} onClose={() => setNotaModal(null)} onGuardar={guardarNotaVenc} />}
    </div>
  )
}

// ---------- Estado de un vencimiento de documento: se actualizó / se aplazó + motivo ----------
function ModalNotaVenc({ datos, onClose, onGuardar }) {
  const { r, estado } = datos
  const esAct = estado === 'actualizado'
  const [motivo, setMotivo] = useState(r?.nota?.motivo || '')
  const [busy, setBusy] = useState(false)
  async function guardar() { setBusy(true); await onGuardar(r, estado, motivo.trim()) }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{esAct ? '📄 El documento se actualizó' : '⏳ El trámite se aplazó'}</h2>
        <p className="mt-0.5 text-sm text-ink-soft">{r?.placa} · {r?.descripcion}</p>
        <label className="label mt-3">{esAct ? 'Observación (opcional)' : 'Motivo del aplazamiento'}</label>
        <textarea className="input mt-1 h-20" value={motivo} onChange={(e) => setMotivo(e.target.value)}
          placeholder={esAct ? 'Ej. SOAT renovado; falta actualizar la fecha en el sistema.' : '¿Por qué se aplazó el trámite?'} />
        <p className="mt-2 text-xs text-ink-faint">Queda visible para el administrador y para mantenimiento. No se quita hasta que cambie la fecha real del documento.</p>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={guardar} disabled={busy || (!esAct && !motivo.trim())} className="btn-primary">{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// ---------- Crear / editar un mantenimiento por hacer ----------
export function ModalMant({ empresa, base, vehiculos, onClose, onSaved }) {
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
    const esNuevo = !f.id
    await saveMantPlan({ ...f, empresa_id: empresa?.id }).catch((e) => alert('No se pudo guardar. ' + (e?.message || '')))
    // Si es un mantenimiento NUEVO, avisa por push al personal de mantenimiento.
    if (esNuevo) notificarMantenimientoNuevo({ empresaId: empresa?.id, placa: f.placa, tipo: f.tipo, descripcion: f.descripcion, fecha: f.fecha_programada }).catch(() => {})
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

// ---------- Registrar el resultado del mantenimiento (desde la app del personal) ----------
export function ModalResultado({ empresa, accion, vehiculos = [], onClose, onSaved }) {
  const { r, tipo, nuevo } = accion
  const esRealizado = tipo === 'realizado'
  const titulo = nuevo ? '✓ Registrar mantenimiento no programado' : esRealizado ? '✓ Se realizó' : tipo === 'aplazado' ? '⏳ Se aplazó' : '✕ No se realizó'
  // Para un registro nuevo (no programado): se elige vehículo, tipo y fecha aquí.
  const [nv, setNv] = useState({ placa: '', vehiculo_id: '', tipo: r.tipo || 'Preventivo', fecha: r.fecha_programada || fechaLocalISO() })
  const tipoActual = nuevo ? nv.tipo : r.tipo
  const [preg, setPreg] = useState([])
  const [resp, setResp] = useState(r.respuestas && typeof r.respuestas === 'object' ? r.respuestas : {})
  const [motivo, setMotivo] = useState(r.motivo || '')
  const [reprog, setReprog] = useState(null)        // null | true | false
  const [nuevaFecha, setNuevaFecha] = useState('')
  const [evid, setEvid] = useState(Array.isArray(r.evidencias) ? r.evidencias : [])
  const [subiendo, setSubiendo] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (esRealizado) getMantPreguntas(empresa?.id).then(setPreg).catch(() => setPreg([...MANT_PREGUNTAS_DEFAULT])) }, [])

  const visibles = preg.filter((q) =>
    (!q.when || (q.when === 'P' && tipoActual === 'Preventivo') || (q.when === 'C' && tipoActual === 'Correctivo'))
    && (!q.soloSi || resp[q.soloSi.id] === q.soloSi.val))
  const setRe = (id, v) => setResp((o) => ({ ...o, [id]: v }))
  const toggleMulti = (id, op) => setResp((o) => { const a = Array.isArray(o[id]) ? o[id] : []; return { ...o, [id]: a.includes(op) ? a.filter((x) => x !== op) : [...a, op] } })

  // Costo total = mano de obra + repuestos + IVA (si tiene). Se calcula solo.
  const totalAuto = numVal(resp.cmo) + numVal(resp.crp) + (resp.iva === 'Sí' ? numVal(resp.ivav) : 0)
  // Al abrir, deja con formato de miles los costos ya guardados.
  useEffect(() => { setResp((o) => { const n = { ...o }; for (const k of MONEY_IDS) if (n[k]) n[k] = fmtMiles(n[k]); return n }) }, [])
  // Mantiene el "Costo total" sincronizado con lo que se escribe.
  useEffect(() => {
    const t = totalAuto ? fmtMiles(String(totalAuto)) : ''
    setResp((o) => (o.ctot === t ? o : { ...o, ctot: t }))
  }, [resp.cmo, resp.crp, resp.iva, resp.ivav])

  async function onFiles(e) {
    const files = [...(e.target.files || [])]
    if (!files.length) return
    setSubiendo(true); setErr('')
    for (const file of files) {
      try {
        const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = async () => { try { res(await subirEvidenciaMant(fr.result, empresa?.id)) } catch (x) { rej(x) } }; fr.onerror = rej; fr.readAsDataURL(file) })
        if (url) setEvid((o) => [...o, url])
      } catch { setErr('No se pudo subir un archivo.') }
    }
    setSubiendo(false)
    e.target.value = ''
  }

  async function guardarCaso(patch) {
    setBusy(true)
    try { await saveMantPlan({ ...r, ...patch, empresa_id: empresa?.id }); onSaved() }
    catch (e) { setErr('No se pudo guardar. ' + (e?.message || '')); setBusy(false) }
  }

  async function confirmar() {
    setErr('')
    if (esRealizado) {
      if (nuevo && !nv.placa) { setErr('Elige el vehículo (placa).'); return }
      for (const q of visibles) {
        if (q.opt) continue
        const v = resp[q.id]
        if (v == null || v === '' || (Array.isArray(v) && !v.length)) { setErr('Responde: ' + q.t); return }
      }
      const extra = nuevo ? { placa: nv.placa, vehiculo_id: nv.vehiculo_id, tipo: nv.tipo, fecha_programada: nv.fecha, descripcion: r.descripcion || 'Mantenimiento registrado desde la app' } : {}
      return guardarCaso({ ...extra, resultado: 'realizado', estado_caso: 'cerrado', fecha_ejecucion: fechaLocalISO(), respuestas: resp, evidencias: evid })
    }
    if (!motivo.trim()) { setErr('Escribe el motivo.'); return }
    if (reprog === null) { setErr('Indica si desea realizarla otro día.'); return }
    if (reprog && !nuevaFecha) { setErr('Elige la nueva fecha.'); return }
    if (reprog) {
      // Historial de aplazamientos: guardamos la fecha que tenía y el motivo, cada vez que se aplaza.
      const previo = Array.isArray(r.historial_aplazos) ? r.historial_aplazos : []
      const entrada = { fecha_anterior: r.fecha_programada || '', motivo: motivo.trim(), aplazado_el: fechaLocalISO() }
      return guardarCaso({ resultado: 'aplazado', estado_caso: 'abierto', motivo: motivo.trim(), fecha_programada: nuevaFecha, historial_aplazos: [...previo, entrada] })
    }
    return guardarCaso({ resultado: tipo, estado_caso: 'cerrado', motivo: motivo.trim() })
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[90vh] w-full overflow-y-auto rounded-t-3xl p-5 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{titulo}</h2>
        {!nuevo && <p className="mt-0.5 text-sm text-ink-soft">{r.placa} · {r.tipo}{r.descripcion ? ` · ${r.descripcion}` : ''}</p>}

        {esRealizado ? (
          <div className="mt-4 flex flex-col gap-4">
            {nuevo && (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-cloud-line p-3 sm:grid-cols-3">
                <div className="sm:col-span-3"><label className="label">Vehículo (placa)</label>
                  <select className="input mt-1" value={nv.placa} onChange={(e) => { const v = vehiculos.find((x) => (x.placa || '') === e.target.value); setNv((o) => ({ ...o, placa: e.target.value, vehiculo_id: v?.id || '' })) }}>
                    <option value="">Selecciona…</option>
                    {vehiculos.map((v) => <option key={v.id} value={v.placa}>{v.placa}{v.numero_interno ? ` · Móvil ${v.numero_interno}` : ''}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2"><label className="label">Tipo</label>
                  <select className="input mt-1" value={nv.tipo} onChange={(e) => setNv((o) => ({ ...o, tipo: e.target.value }))}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select>
                </div>
                <div><label className="label">Fecha</label>
                  <input type="date" className="input mt-1" value={nv.fecha} onChange={(e) => setNv((o) => ({ ...o, fecha: e.target.value }))} />
                </div>
              </div>
            )}
            {visibles.map((q) => (
              <div key={q.id}>
                <label className="label">{q.t}{q.opt ? ' (opcional)' : ''}</label>
                {q.type === 'area' ? (
                  <textarea className="input mt-1 h-20" value={resp[q.id] || ''} onChange={(e) => setRe(q.id, e.target.value)} placeholder={q.ph || ''} />
                ) : q.type === 'date' ? (
                  <input type="date" className="input mt-1" value={resp[q.id] || ''} onChange={(e) => setRe(q.id, e.target.value)} />
                ) : q.type === 'choice' ? (
                  <div className="mt-1 flex flex-wrap gap-2">
                    {(q.opts || []).map((op) => (
                      <button key={op} type="button" onClick={() => setRe(q.id, op)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${resp[q.id] === op ? 'bg-brand-500 text-white' : 'bg-cloud text-ink-soft'}`}>{op}</button>
                    ))}
                  </div>
                ) : q.type === 'multi' ? (
                  <div className="mt-1 flex flex-col gap-1.5">
                    {(q.opts || []).map((op) => (
                      <label key={op} className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={(resp[q.id] || []).includes(op)} onChange={() => toggleMulti(q.id, op)} /> {op}</label>
                    ))}
                    {(resp[q.id] || []).includes('Otro') && (
                      <input className="input mt-1" value={resp[q.id + '__otro'] || ''} onChange={(e) => setRe(q.id + '__otro', e.target.value)} placeholder="¿Cuál? Escribe la actividad" />
                    )}
                  </div>
                ) : q.id === 'ctot' ? (
                  <div className="input mt-1 flex items-center justify-between !bg-cloud/60">
                    <span className="font-display text-base font-extrabold text-ink">$ {fmtMiles(String(totalAuto)) || '0'}</span>
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-600">Automático</span>
                  </div>
                ) : MONEY_IDS.includes(q.id) ? (
                  <div className="relative mt-1">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-bold text-ink-faint">$</span>
                    <input className="input pl-7" inputMode="numeric" value={resp[q.id] || ''} onChange={(e) => setRe(q.id, fmtMiles(e.target.value))} placeholder={q.ph || ''} />
                  </div>
                ) : (
                  <input className="input mt-1" value={resp[q.id] || ''} onChange={(e) => setRe(q.id, e.target.value)} placeholder={q.ph || ''} />
                )}
              </div>
            ))}

            {/* Evidencia: foto o PDF */}
            <div>
              <label className="label">Evidencia (foto o PDF) — opcional</label>
              <input type="file" accept="image/*,application/pdf" multiple capture="environment" onChange={onFiles} className="block w-full text-sm text-ink-soft file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500 file:px-3 file:py-1.5 file:text-sm file:font-bold file:text-white" />
              {subiendo && <p className="mt-1 text-xs text-ink-faint">Subiendo…</p>}
              {evid.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {evid.map((u, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-cloud px-2 py-1 text-xs">
                      <a href={u} target="_blank" rel="noreferrer" className="font-semibold text-brand-600">📎 {i + 1}</a>
                      <button onClick={() => setEvid((o) => o.filter((_, j) => j !== i))} className="text-coral-500">✕</button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            <div>
              <label className="label">Motivo <span className="text-coral-500">*</span></label>
              <textarea className="input mt-1 h-20" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="¿Por qué no se realizó?" />
            </div>
            <div>
              <label className="label">¿Desea realizarla otro día?</label>
              <div className="mt-1 flex gap-2">
                <button type="button" onClick={() => setReprog(true)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${reprog === true ? 'bg-brand-600 text-white' : 'bg-cloud text-ink-soft'}`}>Sí, reprogramar</button>
                <button type="button" onClick={() => setReprog(false)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${reprog === false ? 'bg-coral-500 text-white' : 'bg-cloud text-ink-soft'}`}>No, cerrar caso</button>
              </div>
            </div>
            {reprog === true && (
              <div>
                <label className="label">Nueva fecha</label>
                <input type="date" className="input mt-1" value={nuevaFecha} min={fechaLocalISO()} onChange={(e) => setNuevaFecha(e.target.value)} />
                <p className="mt-1 text-xs text-ink-faint">El caso quedará <b>abierto</b> para esa fecha.</p>
              </div>
            )}
            {reprog === false && <p className="rounded-lg bg-coral-400/10 px-3 py-2 text-xs text-coral-600">El caso se <b>cerrará</b> sin realizarse.</p>}
          </div>
        )}

        {err && <p className="mt-3 rounded-lg bg-coral-400/15 px-3 py-2 text-xs font-semibold text-coral-600">{err}</p>}
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost flex-1">Cancelar</button>
          <button onClick={confirmar} disabled={busy || subiendo} className="btn-primary flex-1">{busy ? 'Guardando…' : 'Confirmar'}</button>
        </div>
      </div>
    </div>
  )
}
