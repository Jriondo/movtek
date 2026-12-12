import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  listVehiculos, listConductores, nombreConductor, fechaLocalISO,
  listRodamiento, saveRodamiento, deleteRodamiento,
  listRutasMaestras, saveRutaMaestra, deleteRutaMaestra,
  tiempoRecorrido, kmRecorrido, DESCRIPCIONES_ROD, notificarRutaNueva, propietarioTieneVehiculo,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import BotonExcel from '../components/BotonExcel'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
// Mapa del recorrido GPS: se carga solo cuando se abre un servicio con recorrido.
const MapaRecorrido = lazy(() => import('../components/MapaRecorrido'))

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS_COR = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES_COR = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const hhmm = (t) => (t ? String(t).slice(0, 5) : '')
// "Mar, 01 Dic" a partir de una fecha ISO (YYYY-MM-DD), sin desfase de zona.
function fechaCorta(iso) {
  if (!iso) return ''
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return iso
  const dt = new Date(y, m - 1, d)
  return `${DIAS_COR[dt.getDay()]}, ${String(d).padStart(2, '0')} ${MESES_COR[m - 1]}`
}
const ESTADOS_F = [['todas', 'Todas'], ['pendiente', 'Pendientes'], ['realizada', 'Realizadas'], ['cancelada', 'Canceladas']]
const estadoServicioLabel = (r) => r.estado === 'cancelado' ? 'Cancelado' : (r.hora_final ? 'Realizado' : (r.hora_inicio ? 'En curso' : 'Pendiente'))
// Marca interna: ruta cancelada que se decidió DEJAR cancelada (no reprogramar).
// Se guarda en 'novedad' (que para canceladas no se muestra) para que salga del
// conteo de "pendientes de reprogramar" sin necesitar una columna nueva.
const REPROG_DESCARTADA = 'reprog-descartada'
const esDescartada = (s) => s?.estado === 'cancelado' && s?.novedad === REPROG_DESCARTADA
const PERIODOS = [['todos', 'Todos'], ['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']]

// [desde, hasta] para un preset de periodo (basado en hoy). 'todos'/'personalizado' → sin rango fijo.
function rangoPreset(p) {
  const hoy = new Date(); const iso = (x) => fechaLocalISO(x)
  const y = hoy.getFullYear(), m = hoy.getMonth()
  if (p === 'dia') { const d = iso(hoy); return [d, d] }
  if (p === 'semana') { const off = (hoy.getDay() + 6) % 7; const lun = new Date(hoy); lun.setDate(hoy.getDate() - off); const dom = new Date(lun); dom.setDate(lun.getDate() + 6); return [iso(lun), iso(dom)] }
  if (p === 'mes') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))]
  if (p === 'anio') return [`${y}-01-01`, `${y}-12-31`]
  return ['', '']
}

export default function PlanRodamiento() {
  const { empresa } = useEmpresa() || {}
  const { esPropietario, propietarioId, esAdmin, esOperativo, rol } = useAuth()
  // Solo operativo y administradores pueden crear/editar; los demás solo ven.
  const puedeEditar = esAdmin || esOperativo || rol === 'admin_empresa'
  const [tab, setTab] = useState('crono')
  const [periodo, setPeriodo] = useState('mes')
  const [fIni, setFIni] = useState(() => rangoPreset('mes')[0])
  const [fFin, setFFin] = useState(() => rangoPreset('mes')[1])
  const [estadoF, setEstadoF] = useState('todas') // todas | pendiente | realizada | cancelada
  const [q, setQ] = useState('')
  const [vehiculos, setVehiculos] = useState([])
  const [conductores, setConductores] = useState([])
  const [rutas, setRutas] = useState([])
  const [servicios, setServicios] = useState([])
  const [cargando, setCargando] = useState(true)
  const [modalServ, setModalServ] = useState(null)   // servicio a crear/editar
  const [modalRuta, setModalRuta] = useState(null)   // ruta maestra a crear/editar
  const [detalle, setDetalle] = useState(null)       // servicio seleccionado (iniciar/finalizar/no pude)

  const desde = fIni, hasta = fFin
  function aplicarPeriodo(p) {
    setPeriodo(p)
    if (p !== 'personalizado') { const [a, b] = rangoPreset(p); setFIni(a); setFFin(b) }
  }

  async function cargarBase() {
    let vs = await listVehiculos({ empresaId: empresa?.id }).catch(() => [])
    if (esPropietario) vs = propietarioId ? vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)) : []
    setVehiculos(vs)
    {
      const cs = await listConductores({ empresaId: empresa?.id }).catch(() => [])
      const vistos = new Set(); const out = []
      for (const c of cs) { const k = String(c.documento || '').trim() || `id:${c.id}`; if (!vistos.has(k)) { vistos.add(k); out.push(c) } }
      setConductores(out)
    }
    setRutas(await listRutasMaestras({ empresaId: empresa?.id }).catch(() => []))
  }
  async function cargarServicios() {
    setCargando(true)
    setServicios(await listRodamiento({ empresaId: empresa?.id, desde, hasta }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargarBase() }, [empresa?.id])
  useEffect(() => { cargarServicios() }, [empresa?.id, desde, hasta])

  const filtrados = useMemo(() => {
    let base = servicios
    // El propietario solo ve los servicios asignados a SUS vehículos.
    if (esPropietario && propietarioId) {
      const ids = new Set(vehiculos.map((v) => String(v.id)))
      const placas = new Set(vehiculos.map((v) => (v.placa || '').toUpperCase()))
      base = base.filter((s) => ids.has(String(s.vehiculo_id)) || placas.has((s.placa || '').toUpperCase()))
    }
    // Filtro por estado (pendiente / realizada / cancelada).
    if (estadoF !== 'todas') {
      base = base.filter((s) => {
        const cancelada = s.estado === 'cancelado'
        const realizada = !cancelada && !!s.hora_final
        const pendiente = !cancelada && !s.hora_final
        return (estadoF === 'cancelada' && cancelada) || (estadoF === 'realizada' && realizada) || (estadoF === 'pendiente' && pendiente)
      })
    }
    const t = q.trim().toLowerCase()
    const res = t
      ? base.filter((s) => [s.placa, s.conductor_nombre, s.ruta, s.empresa_cliente, s.origen, s.destino].some((x) => (x || '').toLowerCase().includes(t)))
      : base
    // Siempre ordenado por fecha y luego por la hora asignada.
    return [...res].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.hora_inicial || '').localeCompare(b.hora_inicial || ''))
  }, [servicios, q, estadoF, esPropietario, propietarioId, vehiculos])

  // IDs de servicios cancelados que YA fueron reprogramados (otro servicio apunta a ellos).
  const reprogramadas = useMemo(() => new Set(servicios.map((s) => s.reprograma_de).filter(Boolean).map(String)), [servicios])
  // Mapa id -> servicio (para mostrar "reprograma la ruta del ..." en el servicio nuevo).
  const servPorId = useMemo(() => { const m = {}; servicios.forEach((s) => { m[String(s.id)] = s }); return m }, [servicios])
  // Cuántos servicios NO realizados están pendientes de reprogramar (en lo que se ve).
  const pendientesReprogramar = useMemo(
    () => filtrados.filter((s) => s.estado === 'cancelado' && !reprogramadas.has(String(s.id)) && !esDescartada(s)).length,
    [filtrados, reprogramadas])

  // Abre el formulario para reprogramar un servicio NO realizado: crea uno NUEVO con TODA
  // la información del original ya prellenada (conductor, placa, hora), sin tocar el
  // cancelado. Desde ahí se puede cambiar el vehículo/conductor o escribir a mano quién
  // la hizo con su hora de inicio y hora final.
  function reprogramarServicio(s) {
    setModalServ({
      reprograma_de: s.id,
      _repro_origen: s,
      fecha: s.fecha || fechaLocalISO(),
      ruta: s.ruta || '', ruta_id: s.ruta_id || '', origen: s.origen || '', destino: s.destino || '',
      empresa_cliente: s.empresa_cliente || '', clase: s.clase || '', descripcion: s.descripcion || '',
      hora_inicial: hhmm(s.hora_inicial), hora_inicio: '', hora_final: '',
      conductor_id: s.conductor_id || '', conductor_nombre: s.conductor_nombre || '', placa: s.placa || '', estado: 'programado',
    })
  }

  async function borrarServicio(id) {
    if (!confirm('¿Eliminar este servicio del cronograma?')) return
    await deleteRodamiento(id); cargarServicios()
  }

  // ---- Iniciar / Finalizar / No se pudo (desde el detalle del servicio) ----
  function horaAhora() { return new Date().toTimeString().slice(0, 5) }
  async function iniciarServicio(s, km_inicial) {
    await saveRodamiento({ ...s, hora_inicio: s.hora_inicio || horaAhora(), estado: 'en_curso', km_inicial: km_inicial ?? s.km_inicial ?? '' })
      .catch((e) => alert('No se pudo iniciar. ' + (e?.message || '')))
    setDetalle(null); cargarServicios()
  }
  async function finalizarServicio(s, { km_final, novedad }) {
    const desde = s.hora_inicio || s.hora_inicial
    const fin = horaAhora()
    await saveRodamiento({ ...s, hora_final: fin, estado: 'completado', novedad: novedad || '', tiempo: tiempoRecorrido(desde, fin), km_final: km_final ?? '', km_recorrido: kmRecorrido(s.km_inicial, km_final) })
      .catch((e) => alert('No se pudo finalizar. ' + (e?.message || '')))
    setDetalle(null); cargarServicios()
  }
  async function noPudoServicio(s, motivo) {
    await saveRodamiento({ ...s, estado: 'cancelado', motivo_cancelacion: motivo || '' })
      .catch((e) => alert('No se pudo registrar. ' + (e?.message || '')))
    setDetalle(null); cargarServicios()
  }

  function exportarExcel() {
    if (!filtrados.length) { alert('No hay servicios en este mes para exportar.'); return }
    const cols = [
      { label: 'Fecha de ejecución del servicio', get: (r) => r.fecha },
      { label: 'PLACA', get: (r) => r.placa || '' },
      { label: 'NOMBRE CONDUCTOR', get: (r) => r.conductor_nombre || '' },
      { label: 'Descripción del recorrido', get: (r) => r.descripcion || '' },
      { label: 'Estado', get: (r) => estadoServicioLabel(r),
        color: (r) => r.estado === 'cancelado' ? 'FFDC2626' : (r.hora_final ? 'FF16A34A' : (r.hora_inicio ? 'FF0E9488' : null)) },
      { label: 'Hora asignada', get: (r) => hhmm(r.hora_inicial) },
      { label: 'Hora de inicio (real)', get: (r) => hhmm(r.hora_inicio) },
      { label: 'Hora final', get: (r) => hhmm(r.hora_final) },
      { label: 'Tiempo de recorrido', get: (r) => (r.estado === 'cancelado' ? '' : (r.tiempo || tiempoRecorrido(r.hora_inicial, r.hora_final))) },
      { label: 'Odómetro inicial', get: (r) => (r.km_inicial != null && r.km_inicial !== '' ? Number(r.km_inicial) : '') },
      { label: 'Odómetro final', get: (r) => (r.km_final != null && r.km_final !== '' ? Number(r.km_final) : '') },
      { label: 'Km recorridos', get: (r) => (r.estado === 'cancelado' ? '' : (r.km_recorrido != null && r.km_recorrido !== '' ? Number(r.km_recorrido) : (kmRecorrido(r.km_inicial, r.km_final) || ''))) },
      { label: 'Km por GPS (estimado)', get: (r) => (r.estado === 'cancelado' ? '' : (r.km_gps != null && r.km_gps !== '' ? Number(r.km_gps) : '')) },
      { label: 'Ruta', get: (r) => r.ruta || '' },
      { label: 'Origen', get: (r) => r.origen || '' },
      { label: 'Destino', get: (r) => r.destino || '' },
      { label: 'EMPRESA', get: (r) => r.empresa_cliente || '' },
      { label: 'Clase', get: (r) => r.clase || '' },
      { label: 'Motivo / Novedad', get: (r) => r.estado === 'cancelado' ? (r.motivo_cancelacion || 'Sin especificar') : (r.novedad || ''),
        color: (r) => r.estado === 'cancelado' ? 'FFDC2626' : null },
    ]
    descargarExcel(`Plan_rodamiento_${desde}_a_${hasta}`, cols, filtrados, `PLAN DE RODAMIENTO · ${desde} a ${hasta}`, { empresa })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-extrabold text-ink">🗓️ Plan de rodamiento</h1>
        <div className="flex flex-wrap gap-2">
          {puedeEditar && (
            <button onClick={() => setTab(tab === 'crono' ? 'rutas' : 'crono')} className="btn-ghost">
              {tab === 'crono' ? '⚙️ Rutas maestras' : '← Cronograma'}
            </button>
          )}
          {tab === 'crono' && <>
            <BotonExcel onClick={exportarExcel}>Excel</BotonExcel>
            {puedeEditar && <button onClick={() => setModalServ({})} className="btn-primary">+ Servicio</button>}
          </>}
          {tab === 'rutas' && puedeEditar && <button onClick={() => setModalRuta({})} className="btn-primary">+ Ruta</button>}
        </div>
      </div>

      {tab === 'rutas' ? (
        <RutasMaestras rutas={rutas} onNew={() => setModalRuta({})} onEdit={(r) => setModalRuta(r)}
          onDelete={async (id) => { if (confirm('¿Eliminar esta ruta maestra?')) { await deleteRutaMaestra(id); cargarBase() } }} />
      ) : (
        <>
          {/* Filtros */}
          <div className="card flex flex-wrap items-end gap-3 p-3">
            <div>
              <label className="label">Periodo</label>
              <select className="input mt-1 w-auto" value={periodo} onChange={(e) => aplicarPeriodo(e.target.value)}>
                {PERIODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Fecha inicio</label>
              <input type="date" className="input mt-1 w-auto" value={fIni} onChange={(e) => setFIni(e.target.value)} />
            </div>
            <div>
              <label className="label">Fecha final</label>
              <input type="date" className="input mt-1 w-auto" value={fFin} onChange={(e) => setFFin(e.target.value)} />
            </div>
            <button onClick={cargarServicios} disabled={cargando} className="btn-primary">{cargando ? 'Buscando…' : '🔍 Buscar'}</button>
            <input className="input mt-1 w-full min-w-0 md:w-auto md:flex-1" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar placa, conductor, ruta, empresa…" />
            <span className="pb-2 text-sm text-ink-soft">{filtrados.length} servicio(s)</span>
          </div>

          {/* Chips de estado (pendientes / realizadas / canceladas) */}
          <div className="flex flex-wrap gap-2">
            {ESTADOS_F.map(([v, l]) => (
              <button key={v} onClick={() => setEstadoF(v)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${estadoF === v ? 'bg-brand-500 text-white shadow-glow' : 'bg-cloud text-ink-soft hover:text-ink'}`}>
                {l}
              </button>
            ))}
          </div>

          {cargando ? <p className="text-ink-faint">Cargando…</p> : (
            <>
              {puedeEditar && pendientesReprogramar > 0 && (
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-800">
                  🔁 {pendientesReprogramar} servicio{pendientesReprogramar > 1 ? 's' : ''} no realizado{pendientesReprogramar > 1 ? 's' : ''} pendiente{pendientesReprogramar > 1 ? 's' : ''} de reprogramar.
                </div>
              )}
              {/* TARJETAS (celular) */}
              <div className="flex flex-col gap-3 md:hidden">
                {filtrados.map((s) => <TarjetaServicio key={s.id} s={s} puedeEditar={puedeEditar} esAdmin={esAdmin}
                  reprogramada={reprogramadas.has(String(s.id))} origen={s.reprograma_de ? servPorId[String(s.reprograma_de)] : null}
                  onAbrir={() => setDetalle(s)}
                  onEdit={() => setModalServ(s)} onDelete={() => borrarServicio(s.id)} onReprogramar={() => reprogramarServicio(s)} />)}
                {filtrados.length === 0 && (
                  <div className="card p-8 text-center text-ink-soft">
                    {puedeEditar ? 'Sin servicios en este periodo. Usa "+ Servicio" para agregar al cronograma.' : 'No hay servicios en este periodo.'}
                  </div>
                )}
              </div>

              {/* TABLA (computador) — columnas agrupadas para que quepa sin tanto desplazamiento */}
              <div className="hidden card overflow-x-auto p-0 md:block">
                <table className="w-full min-w-[860px] text-xs">
                  <thead>
                    <tr className="bg-cloud text-left">
                      {['Fecha', 'Placa', 'Conductor', 'Servicio', 'Ruta (origen → destino)', 'Estado', 'Ejecución', 'Km', 'Motivo / Novedad', 'Acciones'].map((h) => (
                        <th key={h} className="whitespace-nowrap px-2.5 py-2.5 font-bold text-ink">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((s) => {
                      const cancelado = s.estado === 'cancelado'
                      const kmRec = s.km_recorrido != null && s.km_recorrido !== '' ? s.km_recorrido : kmRecorrido(s.km_inicial, s.km_final)
                      return (
                      <tr key={s.id} onClick={() => setDetalle(s)} className="cursor-pointer border-t border-cloud-line align-top hover:bg-brand-50/60" title="Ver / gestionar servicio (iniciar, finalizar, no se pudo)">
                        <td className="whitespace-nowrap px-2.5 py-2">
                          <div className="font-semibold text-ink">{s.fecha}</div>
                          {s.hora_inicial && <div className="text-[11px] tabular-nums text-ink-faint">⏱ asignada {hhmm(s.hora_inicial)}</div>}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 font-bold">{s.placa || '—'}</td>
                        <td className="px-2.5 py-2">{s.conductor_nombre || '—'}</td>
                        <td className="px-2.5 py-2 max-w-[180px]">
                          <div className="text-ink">{s.descripcion || (s.empresa_cliente || '—')}</div>
                          {(s.clase || s.empresa_cliente) && <div className="text-[11px] text-ink-faint">{[s.clase, s.empresa_cliente].filter(Boolean).join(' · ')}</div>}
                          {s.auto && <div className="mt-0.5"><span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-600">⚙️ Automática</span></div>}
                        </td>
                        <td className="px-2.5 py-2 max-w-[190px]">
                          {s.ruta && <div className="font-medium text-ink">{s.ruta}</div>}
                          {(s.origen || s.destino)
                            ? <div className="text-[11px] text-ink-faint">{s.origen || '—'} → {s.destino || '—'}</div>
                            : (!s.ruta && <span className="text-ink-faint">—</span>)}
                        </td>
                        <td className="px-2.5 py-2">
                          {cancelado
                            ? <span className="pill bg-coral-400/15 text-coral-500">✕ Cancelado</span>
                            : s.hora_final
                              ? <span className="pill bg-mint-500/15 text-mint-600">✓ Realizado</span>
                              : s.hora_inicio
                                ? <span className="pill bg-teal-400/20 text-teal-700">▶ En curso</span>
                                : <span className="pill bg-amber-400/20 text-amber-700">⏳ Pendiente</span>}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 tabular-nums">
                          {cancelado
                            ? <span className="font-bold text-coral-500" title={s.motivo_cancelacion || ''}>—</span>
                            : <>
                                <div>{s.hora_inicio ? hhmm(s.hora_inicio) : '—'} <span className="text-ink-faint">→</span> {s.hora_final ? hhmm(s.hora_final) : '—'}</div>
                                {s.hora_final
                                  ? <div className="text-[11px] text-ink-faint">⏱ {s.tiempo || ''}</div>
                                  : <div className="text-[11px] text-amber-600">⏳ pendiente</div>}
                              </>}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 tabular-nums">
                          {cancelado ? <span className="text-ink-faint">—</span>
                            : kmRec !== '' && kmRec != null
                              ? <><div className="font-bold text-ink">{Number(kmRec).toLocaleString('es-CO')} km</div>
                                  {(s.km_inicial || s.km_final) && <div className="text-[11px] text-ink-faint">{s.km_inicial ? Number(s.km_inicial).toLocaleString('es-CO') : '—'}→{s.km_final ? Number(s.km_final).toLocaleString('es-CO') : '—'}</div>}</>
                              : (s.km_inicial ? <div className="text-[11px] text-ink-faint">desde {Number(s.km_inicial).toLocaleString('es-CO')}</div> : <span className="text-ink-faint">—</span>)}
                        </td>
                        <td className="px-2.5 py-2 max-w-[200px]">
                          {cancelado
                            ? <span className="text-coral-500">{s.motivo_cancelacion || 'Sin especificar'}</span>
                            : s.novedad
                              ? <span className="text-amber-700">{s.novedad}</span>
                              : s.reprograma_de && servPorId[String(s.reprograma_de)]
                                ? <span className="text-ink-faint italic">↩︎ reprograma del {servPorId[String(s.reprograma_de)].fecha}</span>
                                : <span className="text-ink-faint">—</span>}
                        </td>
                        <td className="px-2.5 py-2" onClick={(e) => e.stopPropagation()}>
                          {(() => {
                            const realizado = !cancelado && !!s.hora_final
                            const editar = puedeEditar && !realizado && !cancelado
                            const yaReprog = reprogramadas.has(String(s.id))
                            const descartada = esDescartada(s)
                            const puedeReprog = puedeEditar && cancelado && !yaReprog && !descartada
                            if (!editar && !esAdmin && !puedeReprog) return <span className="text-ink-faint" title={realizado ? 'Servicio realizado' : ''}>{realizado ? '🔒' : (cancelado && yaReprog ? '↻ Reprogramada' : (descartada ? '↩︎ Dejada cancelada' : '—'))}</span>
                            return <div className="flex flex-col items-stretch gap-1.5">
                              {puedeReprog && <button onClick={() => reprogramarServicio(s)} className="rounded-md bg-brand-500 px-2 py-1 font-bold text-white transition hover:bg-brand-600" title="Crear un servicio nuevo con esta ruta (el cancelado queda como historial)">🔁 Reprogramar</button>}
                              {cancelado && yaReprog && <span className="font-bold text-amber-700">↻ Reprogramada</span>}
                              {cancelado && descartada && !yaReprog && <span className="font-bold text-ink-faint">↩︎ Dejada cancelada</span>}
                              {editar && <button onClick={() => setModalServ(s)} className="rounded-md border border-cloud-line px-2 py-1 font-bold text-brand-600 transition hover:bg-brand-50 hover:border-brand-300">✎ Editar</button>}
                              {esAdmin && <button onClick={() => borrarServicio(s.id)} className="rounded-md border border-coral-400/40 px-2 py-1 font-bold text-coral-500 transition hover:bg-coral-400/10" title="Eliminar (solo superadministrador)">🗑 Eliminar</button>}
                            </div>
                          })()}
                        </td>
                      </tr>
                    )})}
                    {filtrados.length === 0 && <tr><td colSpan={10} className="px-3 py-8 text-center text-ink-soft">{puedeEditar ? 'Sin servicios. Usa "+ Servicio" para agregar al cronograma.' : 'No tienes servicios asignados en este periodo.'}</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {modalServ && (
        <ModalServicio empresa={empresa} base={modalServ} rutas={rutas} vehiculos={vehiculos} conductores={conductores} servicios={servicios}
          onClose={() => setModalServ(null)} onSaved={() => { setModalServ(null); cargarServicios() }} />
      )}
      {modalRuta && (
        <ModalRuta empresa={empresa} base={modalRuta}
          onClose={() => setModalRuta(null)} onSaved={() => { setModalRuta(null); cargarBase() }} />
      )}
      {detalle && (
        <ModalDetalleServicio s={detalle} puedeEditar={puedeEditar} esAdmin={esAdmin}
          onClose={() => setDetalle(null)}
          onIniciar={iniciarServicio} onFinalizar={finalizarServicio} onNoPudo={noPudoServicio}
          onEditar={() => { setDetalle(null); setModalServ(detalle) }}
          onReprogramar={() => { setDetalle(null); reprogramarServicio(detalle) }}
          onEliminar={() => { const id = detalle.id; setDetalle(null); borrarServicio(id) }} />
      )}
    </div>
  )
}

// ---------- Tarjeta de un servicio (estilo "Mis rutas") ----------
function TarjetaServicio({ s, puedeEditar, esAdmin, onEdit, onDelete, reprogramada = false, origen = null, onReprogramar, onAbrir }) {
  const cancelada = s.estado === 'cancelado'
  const realizada = !cancelada && !!s.hora_final
  const horaBadge = realizada && s.hora_inicio
    ? `${hhmm(s.hora_inicio)}–${hhmm(s.hora_final)}`
    : (realizada ? hhmm(s.hora_final) : hhmm(s.hora_inicial))
  const tiempo = s.tiempo || tiempoRecorrido(s.hora_inicial, s.hora_final)
  const kmRec = s.km_recorrido != null && s.km_recorrido !== '' ? s.km_recorrido : kmRecorrido(s.km_inicial, s.km_final)
  return (
    <div className={`card p-4 ${cancelada ? 'border-coral-400/40' : ''}`}>
      <div className="-m-1 flex cursor-pointer items-start justify-between gap-3 rounded-xl p-1 hover:bg-brand-50/60" onClick={onAbrir} title="Tocar para gestionar (iniciar, finalizar, no se pudo)">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-soft">{fechaCorta(s.fecha)}{s.descripcion ? ` · ${s.descripcion}` : ''}</p>
          <h3 className="truncate font-display text-lg font-extrabold text-ink">{s.empresa_cliente || s.ruta || s.placa || 'Servicio'}</h3>
          {(s.origen || s.destino) && <p className="text-sm text-ink-soft">{s.origen || '—'} → {s.destino || '—'}</p>}
          <p className="truncate text-xs text-ink-faint">{[s.placa, s.conductor_nombre].filter(Boolean).join(' · ') || '—'}</p>
        </div>
        {horaBadge && <span className="pill flex-none bg-brand-50 tabular-nums text-brand-600">{horaBadge}</span>}
      </div>

      <div className="mt-2 text-sm font-semibold">
        {cancelada ? <span className="text-coral-500">✕ No realizado{s.motivo_cancelacion ? ` · ${s.motivo_cancelacion}` : ''}</span>
          : realizada ? <span className="text-mint-600">✓ Terminado{tiempo ? ` · ${tiempo}` : ''}</span>
            : s.hora_inicio ? <span className="text-teal-600">▶ En curso</span>
              : <span className="text-amber-600">⏳ Pendiente</span>}
        {!cancelada && s.novedad && <span className="text-amber-600"> · {s.novedad}</span>}
      </div>
      {!cancelada && (kmRec !== '' && kmRec != null || s.km_inicial) && (
        <p className="mt-0.5 text-xs tabular-nums text-ink-soft">🚍 {kmRec !== '' && kmRec != null ? <b className="text-ink">{Number(kmRec).toLocaleString('es-CO')} km</b> : <>desde {Number(s.km_inicial).toLocaleString('es-CO')}</>}</p>
      )}

      {/* Este servicio REPROGRAMA a uno anterior no realizado */}
      {origen && <p className="mt-1 text-xs italic text-ink-faint">↩︎ Reprograma la ruta del {fechaCorta(origen.fecha)} (no realizada)</p>}
      {/* Servicio cancelado que YA fue reprogramado */}
      {cancelada && reprogramada && <p className="mt-1 text-xs font-bold text-amber-700">↻ Reprogramada</p>}
      {/* Servicio cancelado que se decidió DEJAR cancelado (no reprogramar) */}
      {cancelada && !reprogramada && esDescartada(s) && <p className="mt-1 text-xs font-bold text-ink-faint">↩︎ Dejada cancelada (no se reprograma)</p>}

      {(() => {
        const editar = puedeEditar && !realizada && !cancelada
        const puedeReprog = puedeEditar && cancelada && !reprogramada && !esDescartada(s)
        if (!editar && !esAdmin && !puedeReprog) return realizada ? <p className="mt-3 text-xs font-semibold text-ink-faint">🔒 Servicio realizado — no editable.</p> : null
        return (
          <div className="mt-3 flex flex-wrap gap-2">
            {puedeReprog && <button onClick={onReprogramar} className="flex-1 rounded-xl bg-brand-500 py-2 text-sm font-bold text-white hover:bg-brand-600">🔁 Reprogramar</button>}
            {editar && <button onClick={onEdit} className={`${puedeReprog ? 'flex-none px-4' : 'flex-1'} rounded-xl border border-cloud-line py-2 text-sm font-bold text-ink-soft hover:bg-cloud`}>✎ Editar</button>}
            {esAdmin && <button onClick={onDelete} title="Eliminar (solo superadministrador)" className="flex-none rounded-xl border border-coral-400 px-4 py-2 text-sm font-bold text-coral-500 hover:bg-coral-400/10">🗑️</button>}
          </div>
        )
      })()}
    </div>
  )
}

// ---------- Detalle del servicio: iniciar / finalizar / no se pudo ----------
function ModalDetalleServicio({ s, puedeEditar, esAdmin, onClose, onIniciar, onFinalizar, onNoPudo, onEditar, onReprogramar, onEliminar }) {
  const cancelado = s.estado === 'cancelado'
  const realizado = !cancelado && !!s.hora_final
  const enCurso = !cancelado && !realizado && !!s.hora_inicio
  const pendiente = !cancelado && !realizado && !enCurso
  const [paso, setPaso] = useState('ver')   // ver | iniciar | finalizar | nopudo
  const [kmInicial, setKmInicial] = useState('')
  const [kmFinal, setKmFinal] = useState('')
  const [novedad, setNovedad] = useState('')
  const [motivo, setMotivo] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const soloDig = (v) => (v || '').replace(/[^\d]/g, '')
  const kmRec = s.km_recorrido != null && s.km_recorrido !== '' ? s.km_recorrido : kmRecorrido(s.km_inicial, s.km_final)
  const recVivo = kmRecorrido(s.km_inicial, kmFinal)
  const fmtKm = (x) => (x === '' || x == null ? '—' : Number(x).toLocaleString('es-CO'))

  const EstadoPill = () => cancelado
    ? <span className="pill bg-coral-400/15 text-coral-500">✕ No realizado</span>
    : realizado ? <span className="pill bg-mint-500/15 text-mint-600">✓ Realizado</span>
      : enCurso ? <span className="pill bg-teal-400/20 text-teal-700">▶ En curso</span>
        : <span className="pill bg-amber-400/20 text-amber-700">⏳ Pendiente</span>

  async function run(fn) { setBusy(true); await fn(); setBusy(false) }
  function confirmarFinalizar() {
    setErr('')
    if (s.km_inicial && kmFinal && Number(kmFinal) < Number(s.km_inicial)) { setErr('El odómetro final no puede ser menor que el inicial.'); return }
    run(() => onFinalizar(s, { km_final: kmFinal || '', novedad: novedad.trim() }))
  }
  function confirmarNoPudo() {
    setErr('')
    if (!motivo.trim()) { setErr('Escribe el motivo por el que no se pudo realizar.'); return }
    run(() => onNoPudo(s, motivo.trim()))
  }

  const Fila = ({ label, children }) => (
    <div className="flex items-baseline justify-between gap-3 border-b border-cloud-line/60 py-1.5 last:border-0">
      <span className="text-xs text-ink-faint">{label}</span>
      <span className="text-right text-sm font-semibold tabular-nums text-ink">{children}</span>
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[90vh] w-full overflow-y-auto rounded-t-3xl p-5 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink-soft">{fechaCorta(s.fecha)}{s.descripcion ? ` · ${s.descripcion}` : ''}</p>
            <h2 className="font-display text-xl font-extrabold text-ink">{s.ruta || s.empresa_cliente || s.placa || 'Servicio'}</h2>
            {(s.origen || s.destino) && <p className="text-sm text-ink-soft">{s.origen || '—'} → {s.destino || '—'}</p>}
            <p className="text-xs text-ink-faint">{[s.placa, s.conductor_nombre, s.empresa_cliente].filter(Boolean).join(' · ') || '—'}</p>
            {s.auto && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-600">⚙️ Ruta automática (FUEC)</span>}
          </div>
          <EstadoPill />
        </div>

        {/* Resumen de tiempos y km */}
        <div className="mt-3 rounded-xl bg-cloud/60 px-3 py-2">
          <Fila label="Hora asignada">{hhmm(s.hora_inicial) || '—'}</Fila>
          <Fila label="Inicio real">{s.hora_inicio ? <span className="text-teal-700">{hhmm(s.hora_inicio)}</span> : '—'}</Fila>
          <Fila label="Hora final">{s.hora_final ? <span className="text-mint-600">{hhmm(s.hora_final)}</span> : '—'}</Fila>
          <Fila label="Tiempo de recorrido">{cancelado ? '—' : (s.tiempo || tiempoRecorrido(s.hora_inicial, s.hora_final) || '—')}</Fila>
          <Fila label="Odómetro inicial → final">{fmtKm(s.km_inicial)} → {fmtKm(s.km_final)}</Fila>
          <Fila label="Km recorridos">{cancelado ? '—' : (kmRec !== '' && kmRec != null ? <span className="text-mint-600">{Number(kmRec).toLocaleString('es-CO')} km</span> : '—')}</Fila>
        </div>

        {/* Mapa del recorrido GPS (si el conductor lo grabó desde su app) */}
        {Array.isArray(s.recorrido_gps) && s.recorrido_gps.length > 1 && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-faint">🗺️ Recorrido por GPS</span>
              {s.km_gps != null && s.km_gps !== '' && <span className="text-xs font-bold tabular-nums text-ink-soft">{Number(s.km_gps).toLocaleString('es-CO')} km (estimado)</span>}
            </div>
            <Suspense fallback={<div className="grid h-[240px] place-items-center rounded-xl bg-cloud text-sm text-ink-faint">Cargando mapa…</div>}>
              <MapaRecorrido puntos={s.recorrido_gps} alto={240} />
            </Suspense>
          </div>
        )}

        {cancelado && s.motivo_cancelacion && <p className="mt-2 rounded-lg bg-coral-400/10 px-3 py-2 text-sm font-semibold text-coral-500">✕ {s.motivo_cancelacion}</p>}
        {!cancelado && s.novedad && s.novedad !== REPROG_DESCARTADA && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">⚠ Novedad: {s.novedad}</p>}

        {/* ---- Paso: iniciar ---- */}
        {paso === 'iniciar' && (
          <div className="mt-3 rounded-xl border border-teal-300 bg-teal-50/60 p-3">
            <p className="text-xs font-semibold text-teal-800">🕒 La hora de inicio se registra automáticamente al iniciar.</p>
            <label className="label mt-3">Kilometraje del odómetro al iniciar <span className="text-ink-faint">(opcional)</span></label>
            <input inputMode="numeric" className="input mt-1 tabular-nums" value={kmInicial} onChange={(e) => setKmInicial(soloDig(e.target.value))} placeholder="Ej. 125400" />
            <p className="mt-1 text-[11px] text-ink-faint">Lo que marca el tablero del vehículo. Al finalizar se anota el final y se calculan los km.</p>
            <div className="mt-3 flex gap-2">
              <button onClick={() => { setPaso('ver'); setErr('') }} className="btn-ghost flex-1">Atrás</button>
              <button onClick={() => run(() => onIniciar(s, kmInicial || ''))} disabled={busy} className="btn-primary flex-1">{busy ? 'Guardando…' : '▶ Iniciar ahora'}</button>
            </div>
          </div>
        )}

        {/* ---- Paso: finalizar ---- */}
        {paso === 'finalizar' && (
          <div className="mt-3 rounded-xl border border-mint-500/40 bg-mint-500/10 p-3">
            <p className="text-xs font-semibold text-mint-600">🕒 La hora de finalización se registra automáticamente al terminar.</p>
            <label className="label mt-3">Kilometraje del odómetro al terminar <span className="text-ink-faint">(opcional)</span></label>
            <input inputMode="numeric" className="input mt-1 tabular-nums" value={kmFinal} onChange={(e) => setKmFinal(soloDig(e.target.value))} placeholder="Ej. 125480" />
            {s.km_inicial
              ? <p className="mt-1 text-[11px] text-ink-faint">Odómetro al iniciar: <b className="text-ink-soft">{Number(s.km_inicial).toLocaleString('es-CO')}</b>{recVivo !== '' ? <> · Recorrido: <b className="text-mint-600">{Number(recVivo).toLocaleString('es-CO')} km</b></> : ''}</p>
              : <p className="mt-1 text-[11px] text-ink-faint">No hay odómetro inicial, así que no se calcularán los km recorridos.</p>}
            <label className="label mt-3">Novedad del recorrido <span className="text-ink-faint">(opcional)</span></label>
            <textarea className="input mt-1 h-20" value={novedad} onChange={(e) => setNovedad(e.target.value)} placeholder="Ej. retraso por trancón, vía cerrada…" />
            {err && <p className="mt-2 rounded-lg bg-coral-400/15 px-3 py-2 text-xs font-semibold text-coral-500">{err}</p>}
            <div className="mt-3 flex gap-2">
              <button onClick={() => { setPaso('ver'); setErr('') }} className="btn-ghost flex-1">Atrás</button>
              <button onClick={confirmarFinalizar} disabled={busy} className="btn-primary flex-1">{busy ? 'Guardando…' : '✓ Finalizar ahora'}</button>
            </div>
          </div>
        )}

        {/* ---- Paso: no se pudo ---- */}
        {paso === 'nopudo' && (
          <div className="mt-3 rounded-xl border border-coral-400/50 bg-coral-400/10 p-3">
            <label className="label">Motivo (por qué no se pudo realizar) <span className="text-coral-500">*</span></label>
            <textarea className="input mt-1 h-20" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. daño mecánico, accidente, no se presentó el personal…" />
            {err && <p className="mt-2 rounded-lg bg-coral-400/15 px-3 py-2 text-xs font-semibold text-coral-500">{err}</p>}
            <div className="mt-3 flex gap-2">
              <button onClick={() => { setPaso('ver'); setErr('') }} className="btn-ghost flex-1">Atrás</button>
              <button onClick={confirmarNoPudo} disabled={busy} className="flex-1 rounded-xl bg-coral-500 py-2 text-sm font-bold text-white hover:opacity-90">{busy ? 'Guardando…' : '✕ Confirmar'}</button>
            </div>
          </div>
        )}

        {/* ---- Acciones principales (vista normal) ---- */}
        {paso === 'ver' && (
          <div className="mt-4 flex flex-col gap-2">
            {puedeEditar && pendiente && (
              <div className="flex gap-2">
                <button onClick={() => setPaso('iniciar')} className="flex-1 rounded-xl bg-teal-600 py-2.5 text-sm font-extrabold text-white hover:bg-teal-700">▶ Iniciar</button>
                <button onClick={() => setPaso('nopudo')} className="flex-1 rounded-xl border border-coral-400 py-2.5 text-sm font-bold text-coral-500 hover:bg-coral-400/10">✕ No se pudo</button>
              </div>
            )}
            {puedeEditar && enCurso && (
              <div className="flex gap-2">
                <button onClick={() => setPaso('finalizar')} className="flex-1 rounded-xl bg-mint-600 py-2.5 text-sm font-extrabold text-white hover:opacity-90">✓ Finalizar</button>
                <button onClick={() => setPaso('nopudo')} className="flex-1 rounded-xl border border-coral-400 py-2.5 text-sm font-bold text-coral-500 hover:bg-coral-400/10">✕ No se pudo</button>
              </div>
            )}
            {realizado && <p className="rounded-lg bg-cloud px-3 py-2 text-xs font-semibold text-ink-faint">🔒 Servicio realizado. El conductor también puede registrarlo desde su app.</p>}
            {/* Enlaces secundarios */}
            <div className="mt-1 flex flex-wrap gap-2">
              {puedeEditar && !realizado && !cancelado && <button onClick={onEditar} className="flex-1 rounded-xl border border-cloud-line py-2 text-sm font-bold text-brand-600 hover:bg-brand-50">✎ Editar datos</button>}
              {puedeEditar && cancelado && <button onClick={onReprogramar} className="flex-1 rounded-xl bg-brand-500 py-2 text-sm font-bold text-white hover:bg-brand-600">🔁 Reprogramar</button>}
              {esAdmin && <button onClick={onEliminar} className="flex-none rounded-xl border border-coral-400 px-4 py-2 text-sm font-bold text-coral-500 hover:bg-coral-400/10" title="Eliminar (solo superadministrador)">🗑️</button>}
            </div>
            <button onClick={onClose} className="mt-1 w-full rounded-xl py-2 text-sm font-bold text-ink-soft hover:bg-cloud">Cerrar</button>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------- Rutas maestras (catálogo) ----------
function RutasMaestras({ rutas, onNew, onEdit, onDelete }) {
  return (
    <div className="card p-4">
      <p className="mb-3 text-sm text-ink-soft">Define una vez cada ruta con sus datos fijos (empresa, origen, destino, clase, horas). Luego el cronograma se genera en segundos.</p>
      {rutas.length === 0 ? (
        <div className="py-8 text-center text-ink-soft">Aún no hay rutas. <button onClick={onNew} className="font-bold text-brand-600">+ Crear la primera</button></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-cloud-line text-left text-xs uppercase text-ink-faint">
              <th className="py-2 pr-3">Ruta</th><th className="pr-3">Empresa</th><th className="pr-3">Origen → Destino</th><th></th>
            </tr></thead>
            <tbody>
              {rutas.map((r) => (
                <tr key={r.id} className="border-b border-cloud-line/60">
                  <td className="py-2 pr-3 font-bold text-ink">{r.nombre}</td>
                  <td className="pr-3">{r.empresa_cliente || '—'}</td>
                  <td className="pr-3 text-ink-soft">{r.origen || '—'} → {r.destino || '—'}</td>
                  <td className="whitespace-nowrap pr-1 text-right">
                    <button onClick={() => onEdit(r)} className="mr-2 text-xs font-bold text-brand-600">Editar</button>
                    <button onClick={() => onDelete(r.id)} className="text-xs font-bold text-coral-500">✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function ModalRuta({ empresa, base, onClose, onSaved }) {
  const [f, setF] = useState({
    id: base.id, nombre: base.nombre || '', empresa_cliente: base.empresa_cliente || '', descripcion: base.descripcion || '',
    origen: base.origen || '', destino: base.destino || '',
    tipo: base.tipo || 'ocasional', hora_inicial: hhmm(base.hora_inicial),
  })
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }))
  const [busy, setBusy] = useState(false)
  async function guardar() {
    if (!f.nombre.trim()) { alert('Escribe el nombre de la ruta.'); return }
    if (f.tipo === 'fijo' && !f.hora_inicial) { alert('Como es una ruta FIJA, indica la hora.'); return }
    setBusy(true)
    // Si es ocasional, no guardamos hora fija (el servicio la pondrá a mano).
    const payload = { ...f, hora_inicial: f.tipo === 'fijo' ? f.hora_inicial : '', empresa_id: empresa?.id }
    await saveRutaMaestra(payload).catch((e) => alert('No se pudo guardar. ' + (e?.message || '')))
    setBusy(false); onSaved()
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[88vh] w-full max-w-md overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{base.id ? 'Editar ruta' : 'Nueva ruta maestra'}</h2>
        <div className="mt-3 flex flex-col gap-3">
          <div><label className="label">Nombre de la ruta *</label><input className="input mt-1" value={f.nombre} onChange={(e) => set('nombre', e.target.value)} /></div>
          <div><label className="label">Empresa (cliente)</label><input className="input mt-1" value={f.empresa_cliente} onChange={(e) => set('empresa_cliente', e.target.value)} /></div>
          <div><label className="label">Origen</label><input className="input mt-1" value={f.origen} onChange={(e) => set('origen', e.target.value)} /></div>
          <div><label className="label">Destino</label><input className="input mt-1" value={f.destino} onChange={(e) => set('destino', e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Tipo de ruta</label>
              <select className="input mt-1" value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>
                <option value="ocasional">Ocasional</option>
                <option value="fijo">Fija</option>
              </select>
            </div>
            {f.tipo === 'fijo' && (
              <div><label className="label">Hora *</label>
                <input type="time" className="input mt-1" value={f.hora_inicial} onChange={(e) => set('hora_inicial', e.target.value)} />
              </div>
            )}
          </div>
          {f.tipo === 'fijo' && <p className="-mt-1 text-xs text-ink-faint">Al crear un servicio con esta ruta, la hora se llenará sola. Igual podrás cambiarla.</p>}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={guardar} disabled={busy} className="btn-primary">{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// Buscador desplegable: se ve como un menú, pero deja escribir para filtrar por nombre.
function BuscadorSelect({ value, onChange, options, placeholder = 'Buscar o elegir…', vacioLabel = '—' }) {
  const [abierto, setAbierto] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef(null)
  const nameRef = useRef(`buscar_${Math.random().toString(36).slice(2)}`)
  const sel = options.find((o) => String(o.value) === String(value))
  const texto = abierto ? q : (sel ? sel.label : '')
  const filtradas = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options
  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) { setAbierto(false); setQ('') } }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  const elegir = (v) => { onChange(v); setAbierto(false); setQ('') }
  return (
    <div className="relative mt-1" ref={ref}>
      <input className="input w-full pr-8" value={texto} placeholder={placeholder}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} name={nameRef.current}
        onFocus={() => { setAbierto(true); setQ('') }}
        onChange={(e) => { setQ(e.target.value); setAbierto(true) }} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint">▾</span>
      {abierto && (
        <div className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-cloud-line bg-white py-1 shadow-card">
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir('')}
            className="block w-full px-3 py-2 text-left text-sm text-ink-soft hover:bg-cloud">{vacioLabel}</button>
          {filtradas.map((o) => (
            <button key={o.value} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(o.value)}
              className={`block w-full px-3 py-2 text-left text-sm hover:bg-cloud ${String(o.value) === String(value) ? 'bg-brand-50 font-bold text-brand-600' : 'text-ink'}`}>{o.label}</button>
          ))}
          {filtradas.length === 0 && <p className="px-3 py-2 text-sm text-ink-faint">Sin resultados</p>}
        </div>
      )}
    </div>
  )
}

// ---------- Modal: un servicio (crear/editar) ----------
function ModalServicio({ empresa, base, rutas, vehiculos, conductores, servicios = [], onClose, onSaved }) {
  const [f, setF] = useState({
    id: base.id, fecha: base.fecha || fechaLocalISO(), placa: base.placa || '', clase: base.clase || '',
    conductor_id: base.conductor_id || '', conductor_nombre: base.conductor_nombre || '', descripcion: base.descripcion || '',
    hora_inicial: hhmm(base.hora_inicial), hora_inicio: hhmm(base.hora_inicio), hora_final: hhmm(base.hora_final), ruta: base.ruta || '', ruta_id: base.ruta_id || '',
    origen: base.origen || '', destino: base.destino || '', empresa_cliente: base.empresa_cliente || '', estado: base.estado || 'programado',
    motivo_cancelacion: base.motivo_cancelacion || '', reprograma_de: base.reprograma_de || '',
  })
  const reprog = !!base.reprograma_de
  const reproOrigen = base._repro_origen
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }))
  const [busy, setBusy] = useState(false)

  // Cuántas rutas ya tiene ese conductor ese día (sin contar la actual ni las canceladas).
  const rutasCondDia = useMemo(() => {
    if (!f.conductor_id || !f.fecha) return 0
    return servicios.filter((s) => String(s.conductor_id) === String(f.conductor_id) && s.fecha === f.fecha && String(s.id) !== String(f.id || '') && s.estado !== 'cancelado').length
  }, [servicios, f.conductor_id, f.fecha, f.id])

  function aplicarRuta(id) {
    const r = rutas.find((x) => String(x.id) === String(id))
    if (!r) { set('ruta_id', ''); return }
    setF((o) => ({ ...o, ruta_id: r.id, ruta: r.nombre, descripcion: r.descripcion || o.descripcion, origen: r.origen || '', destino: r.destino || '', empresa_cliente: r.empresa_cliente || '', clase: o.clase || r.clase || '', hora_inicial: o.hora_inicial || hhmm(r.hora_inicial), hora_final: o.hora_final || hhmm(r.hora_final) }))
  }
  function aplicarPlaca(placa) {
    const v = vehiculos.find((x) => (x.placa || '') === placa)
    setF((o) => ({ ...o, placa, clase: v?.clase || o.clase }))
  }
  async function guardar() {
    // No permitir programar una hora de inicio que YA pasó cuando el servicio es para hoy.
    // Excepción: al REPROGRAMAR/registrar a mano una ruta que YA se realizó, sí se permiten
    // horas anteriores (se está anotando algo que ya ocurrió, no programando a futuro).
    const hoyISO = fechaLocalISO()
    if (!reprog && f.hora_inicial && f.fecha === hoyISO) {
      const d = new Date()
      const ahora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      const horaCambiada = !base.id || f.hora_inicial !== hhmm(base.hora_inicial)
      if (horaCambiada && f.hora_inicial < ahora) {
        alert(`La hora de inicio (${f.hora_inicial}) ya pasó. Para hoy elige una hora igual o posterior a la actual (${ahora}).`)
        return
      }
    }
    setBusy(true)
    const cond = conductores.find((x) => String(x.id) === String(f.conductor_id))
    const datos = { ...f, empresa_id: empresa?.id, conductor_nombre: cond ? nombreConductor(cond) : f.conductor_nombre, vehiculo_id: (vehiculos.find((x) => x.placa === f.placa) || {}).id || null }
    // Si se registra la HORA FINAL a mano (p. ej. al reprogramar una ruta que ya se hizo),
    // queda como realizada y se calcula el tiempo desde la hora de inicio real (o la asignada).
    if (f.hora_final && f.estado !== 'cancelado') {
      datos.estado = 'completado'
      datos.tiempo = tiempoRecorrido(f.hora_inicio || f.hora_inicial, f.hora_final)
    }
    await saveRodamiento(datos)
      .catch((e) => alert('No se pudo guardar. ' + (e?.message || '')))
    // Avisa al conductor si se le ACABA de asignar (servicio nuevo) o si al editar
    // se le cambió/asignó un conductor distinto al que tenía. No avisa si se está
    // registrando una ruta que YA se realizó (hora final puesta a mano).
    if (f.conductor_id && String(f.conductor_id) !== String(base.conductor_id || '') && datos.estado !== 'completado') {
      notificarRutaNueva({ conductorId: f.conductor_id, empresaId: empresa?.id, cantidad: 1, fecha: f.fecha }).catch(() => {})
    }
    setBusy(false); onSaved()
  }
  // "No reprogramar · dejar cancelada": marca la ruta original como dejada cancelada
  // a propósito (sale del aviso de "pendientes de reprogramar"). No crea servicio nuevo.
  async function dejarCancelada() {
    if (!reproOrigen?.id) { onClose(); return }
    setBusy(true)
    await saveRodamiento({ ...reproOrigen, estado: 'cancelado', novedad: REPROG_DESCARTADA })
      .catch((e) => alert('No se pudo. ' + (e?.message || '')))
    setBusy(false); onSaved()
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[88vh] w-full max-w-md overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{reprog ? '🔁 Reprogramar servicio' : (base.id ? 'Editar servicio' : 'Nuevo servicio')}</h2>
        {reprog && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            Reprograma el servicio del <b>{reproOrigen ? fechaCorta(reproOrigen.fecha) : ''}</b>{reproOrigen?.motivo_cancelacion ? ` (no realizado: ${reproOrigen.motivo_cancelacion})` : ''}. Se creará un servicio <b>nuevo</b>; el cancelado queda como historial. Viene con la misma información: cambia el <b>vehículo</b> o el <b>conductor</b> si hace falta, o regístrala a mano más abajo. Si <b>no</b> la vas a reprogramar, toca <b>“No reprogramar · dejar cancelada”</b> y queda así.
          </p>
        )}
        <div className="mt-3 flex flex-col gap-3">
          {rutas.length > 0 && (
            <div><label className="label">Usar ruta maestra</label>
              <BuscadorSelect value={f.ruta_id} placeholder="Selecciona tu ruta…" vacioLabel="— Llenar a mano —"
                options={rutas.map((r) => ({ value: r.id, label: r.nombre }))}
                onChange={(id) => (id ? aplicarRuta(id) : set('ruta_id', ''))} />
              <p className="mt-1 text-xs text-ink-faint">Escribe para buscar o despliega la lista. Déjalo vacío para llenarlo a mano.</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Fecha</label><input type="date" className="input mt-1" value={f.fecha} onChange={(e) => set('fecha', e.target.value)} /></div>
            <div><label className="label">Tipo de servicio</label>
              <select className="input mt-1" value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)}>
                <option value="">Selecciona…</option>
                <option value="Ingreso Personal">Ingreso</option>
                <option value="Salida Personal">Salida</option>
                <option value="Ocasional">Ocasional</option>
              </select>
            </div>
          </div>
          <div><label className="label">Placa</label>
            <BuscadorSelect value={f.placa} placeholder="Busca o elige la placa…"
              options={vehiculos.map((v) => ({ value: v.placa, label: v.placa }))}
              onChange={(placa) => aplicarPlaca(placa)} />
            {f.clase && <p className="mt-1 text-xs text-ink-faint">Clase: {f.clase}</p>}
          </div>
          <div><label className="label">Conductor</label>
            <BuscadorSelect value={f.conductor_id} placeholder="Busca o elige el conductor…"
              options={conductores.map((c) => ({ value: c.id, label: nombreConductor(c) }))}
              onChange={(id) => setF((o) => ({ ...o, conductor_id: id, conductor_nombre: id ? '' : o.conductor_nombre }))} />
            {!f.conductor_id && (
              <input className="input mt-2" value={f.conductor_nombre} onChange={(e) => set('conductor_nombre', e.target.value)}
                placeholder="…o escribe a mano quién la hizo" />
            )}
            {f.conductor_id && f.fecha && (
              <p className="mt-1 rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: 'var(--app-surface-2, #eef2ff)' }}>
                👤 Este conductor ya tiene <b className="text-brand-600">{rutasCondDia}</b> ruta(s) asignada(s) el {String(f.fecha).split('-').reverse().join('/')}{base.id ? '' : <> · con esta serían <b className="text-brand-600">{rutasCondDia + 1}</b></>}.
              </p>
            )}
          </div>
          <div><label className="label">Ruta</label><input className="input mt-1" value={f.ruta} onChange={(e) => set('ruta', e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Origen</label><input className="input mt-1" value={f.origen} onChange={(e) => set('origen', e.target.value)} /></div>
            <div><label className="label">Destino</label><input className="input mt-1" value={f.destino} onChange={(e) => set('destino', e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Empresa</label><input className="input mt-1" value={f.empresa_cliente} onChange={(e) => set('empresa_cliente', e.target.value)} /></div>
            <div><label className="label">Hora inicio</label><input type="time" className="input mt-1" value={f.hora_inicial} onChange={(e) => set('hora_inicial', e.target.value)} /></div>
          </div>
          {reprog ? (
            <div className="rounded-lg bg-amber-50 px-3 py-2.5">
              <p className="mb-2 text-xs font-semibold text-amber-800">Si la ruta ya se realizó, regístrala a mano (opcional):</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Hora de inicio real</label><input type="time" className="input mt-1" value={f.hora_inicio} onChange={(e) => set('hora_inicio', e.target.value)} /></div>
                <div><label className="label">Hora final</label><input type="time" className="input mt-1" value={f.hora_final} onChange={(e) => set('hora_final', e.target.value)} /></div>
              </div>
              {f.hora_final
                ? <p className="mt-2 text-xs text-ink-soft">Tiempo: <b className="text-ink">{tiempoRecorrido(f.hora_inicio || f.hora_inicial, f.hora_final) || '—'}</b>. Quedará como <b className="text-ink">realizada</b>.</p>
                : <p className="mt-1 text-[11px] text-ink-faint">Si lo dejas en blanco, queda <b>pendiente</b> para que el conductor la registre desde su app.</p>}
            </div>
          ) : (
            <p className="rounded-lg bg-cloud px-3 py-2 text-xs text-ink-soft">La <b>hora final</b> y el tiempo los registra el conductor desde su app al terminar el servicio.{f.hora_final ? <> · Hora final: <b className="text-ink">{hhmm(f.hora_final)}</b> · Tiempo: <b className="text-ink">{tiempoRecorrido(f.hora_inicial, f.hora_final) || '—'}</b></> : ''}</p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button onClick={reprog ? dejarCancelada : onClose} disabled={busy} className="btn-ghost">{reprog ? 'No reprogramar · dejar cancelada' : 'Cancelar'}</button>
          <button onClick={guardar} disabled={busy} className="btn-primary ml-auto">{busy ? 'Guardando…' : (reprog ? 'Reprogramar' : 'Guardar')}</button>
        </div>
      </div>
    </div>
  )
}
