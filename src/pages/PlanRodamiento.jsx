import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  listVehiculos, listConductores, nombreConductor, fechaLocalISO,
  listRodamiento, saveRodamiento, deleteRodamiento,
  listRutasMaestras, saveRutaMaestra, deleteRutaMaestra,
  tiempoRecorrido, kmRecorrido, paradasGps, DESCRIPCIONES_ROD, notificarRutaNueva, propietarioTieneVehiculo,
  generarRodamientoAutomatico, enlaceRecorridoGoogle, listRutasEnVivo, posicionRuta,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import { GPS_INTERVALO_MS } from '../lib/ajustes'
import BotonExcel from '../components/BotonExcel'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
// Mapa del recorrido GPS: se carga solo cuando se abre un servicio con recorrido.
const MapaRecorrido = lazy(() => import('../components/MapaRecorrido'))
// Mapa "En vivo": se carga solo al abrir el seguimiento en tiempo real.
const MapaEnVivo = lazy(() => import('../components/MapaEnVivo'))

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS_COR = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES_COR = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
// Muestra la hora siempre como HH:MM con cero adelante (07:43, no 7:43).
const hhmm = (t) => {
  if (!t) return ''
  const m = String(t).match(/(\d{1,2}):(\d{2})/)
  if (!m) return String(t).slice(0, 5)
  return `${m[1].padStart(2, '0')}:${m[2]}`
}
// Primera letra de cada palabra en mayúscula y el resto en minúscula.
// Respeta siglas cortas como "SAS" o "S.A.S" y preposiciones/artículos comunes.
const MINUSC = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'en', 'a'])
function tituloTexto(v) {
  if (v == null) return ''
  const s = String(v).trim()
  if (!s) return ''
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => {
      // Siglas: 2-4 letras sin vocales (p. ej. SAS, LTDA) o con puntos -> mayúsculas.
      if (/^[a-záéíóúñ]\.([a-záéíóúñ]\.?)+$/i.test(p)) return p.toUpperCase()
      if (i > 0 && MINUSC.has(p)) return p
      return p.charAt(0).toUpperCase() + p.slice(1)
    })
    .join(' ')
}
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
  // Eliminar rutas: superadministrador y administrador de la empresa.
  const puedeEliminar = esAdmin || rol === 'admin_empresa'
  const [tab, setTab] = useState('crono')
  const [periodo, setPeriodo] = useState('dia')
  const [fIni, setFIni] = useState(() => rangoPreset('dia')[0])
  const [fFin, setFFin] = useState(() => rangoPreset('dia')[1])
  const [estadoF, setEstadoF] = useState('todas') // todas | pendiente | realizada | cancelada
  const [q, setQ] = useState('')
  const [vehiculos, setVehiculos] = useState([])
  const [conductores, setConductores] = useState([])
  const [rutas, setRutas] = useState([])
  const [servicios, setServicios] = useState([])
  const [cargando, setCargando] = useState(true)
  const [genBusy, setGenBusy] = useState(false)
  const [modalServ, setModalServ] = useState(null)   // servicio a crear/editar
  const [modalRuta, setModalRuta] = useState(null)   // ruta maestra a crear/editar
  const [selId, setSelId] = useState(null)           // servicio seleccionado en el panel (escritorio)
  const [modalDet, setModalDet] = useState(null)     // servicio abierto en modal (celular)
  const [vivoOpen, setVivoOpen] = useState(false)    // seguimiento EN VIVO abierto
  const [vivos, setVivos] = useState([])             // rutas en curso con posición en vivo

  const desde = fIni, hasta = fFin
  function aplicarPeriodo(p) {
    setPeriodo(p)
    if (p !== 'personalizado') { const [a, b] = rangoPreset(p); setFIni(a); setFFin(b) }
  }

  async function cargarBase() {
    // Las 3 consultas son independientes -> se piden EN PARALELO (no una tras otra),
    // así el cargue tarda lo que la más lenta, no la suma de las tres.
    const [vsRaw, cs, rutasM] = await Promise.all([
      listVehiculos({ empresaId: empresa?.id }).catch(() => []),
      listConductores({ empresaId: empresa?.id }).catch(() => []),
      listRutasMaestras({ empresaId: empresa?.id }).catch(() => []),
    ])
    let vs = vsRaw
    if (esPropietario) vs = propietarioId ? vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)) : []
    setVehiculos(vs)
    const vistos = new Set(); const out = []
    for (const c of cs) { const k = String(c.documento || '').trim() || `id:${c.id}`; if (!vistos.has(k)) { vistos.add(k); out.push(c) } }
    setConductores(out)
    setRutas(rutasM)
  }
  async function cargarServicios() {
    setCargando(true)
    setServicios(await listRodamiento({ empresaId: empresa?.id, desde, hasta }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargarBase() }, [empresa?.id])
  useEffect(() => { cargarServicios() }, [empresa?.id, desde, hasta])

  // --- Generación AUTOMÁTICA de rutas desde los FUEC (ventana móvil de ~2 semanas) ---
  async function generarAuto(manual) {
    if (!empresa?.id || genBusy) return
    setGenBusy(true)
    const r = await generarRodamientoAutomatico({ empresaId: empresa.id, dias: 7 }).catch(() => null)
    setGenBusy(false)
    if (manual) {
      if (!r) alert('No se pudo generar las rutas automáticas. Inténtalo de nuevo.')
      else alert(
        `Rutas automáticas (próxima semana):\n• ${r.creadas} ruta(s) nueva(s)\n• ${r.duplicadas} ya estaban generadas` +
        (r.excluidos ? `\n• ${r.excluidos} FUEC con vehículo excluido` : '')
      )
    }
    if (r && r.creadas > 0) cargarServicios()
  }
  // Una vez al día, al abrir el plan (solo quien puede editar), rellena las rutas que falten.
  useEffect(() => {
    if (!empresa?.id || !puedeEditar) return
    const key = `mk_rodgen_${empresa.id}_${fechaLocalISO()}`
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1') } catch {}
    generarAuto(false)
  }, [empresa?.id, puedeEditar])

  // Seguimiento EN VIVO: mientras la vista está abierta, consulta las rutas en curso
  // y su última posición cada 15 segundos.
  useEffect(() => {
    if (!vivoOpen || !empresa?.id) return
    let vivo = true
    const cargar = async () => {
      const filas = await listRutasEnVivo({ empresaId: empresa.id }).catch(() => [])
      if (!vivo) return
      const ahora = Date.now()
      const lista = (filas || []).map((r) => {
        const pos = r.pos_actual || {}
        const t = pos.t ? new Date(pos.t).getTime() : 0
        return { id: r.id, lat: pos.lat, lng: pos.lng, t, placa: r.placa || '', conductor: r.conductor_nombre || '', ruta: r.ruta || '', minutos: t ? Math.round((ahora - t) / 60000) : null }
      }).filter((v) => Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng)))
      setVivos(lista)
    }
    cargar()
    const it = setInterval(cargar, GPS_INTERVALO_MS)
    return () => { vivo = false; clearInterval(it) }
  }, [vivoOpen, empresa?.id])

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

  // Servicio mostrado en el panel de la derecha (escritorio). Se vuelve a resolver desde
  // la lista filtrada para que, tras recargar, muestre los datos más recientes.
  const sel = useMemo(() => filtrados.find((s) => String(s.id) === String(selId)) || null, [filtrados, selId])
  // Si el servicio elegido ya no está en la lista (cambió el filtro/periodo), se limpia la
  // selección. NO se autoselecciona: el panel queda vacío hasta que el usuario toque uno.
  useEffect(() => {
    if (selId !== null && !filtrados.some((s) => String(s.id) === String(selId))) setSelId(null)
  }, [filtrados, selId])
  // Lista agrupada por fecha para el encabezado "Servicios del día".
  const grupos = useMemo(() => {
    const m = new Map()
    for (const s of filtrados) { const k = s.fecha || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(s) }
    return [...m.entries()]
  }, [filtrados])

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

  // El inicio / finalización / "no se pudo" del servicio se registra ÚNICAMENTE desde la app
  // del conductor o propietario (en la calle). La plataforma web solo consulta y administra.

  function exportarExcel() {
    if (!filtrados.length) { alert('No hay servicios en este mes para exportar.'); return }
    const cols = [
      { label: 'Fecha de ejecución del servicio', get: (r) => r.fecha },
      { label: 'PLACA', get: (r) => (r.placa || '').toUpperCase() },
      { label: 'NOMBRE CONDUCTOR', get: (r) => tituloTexto(r.conductor_nombre) },
      { label: 'Empresa o persona', get: (r) => tituloTexto(r.empresa_cliente) },
      { label: 'Ruta', get: (r) => tituloTexto(r.ruta) },
      { label: 'Descripción del recorrido', get: (r) => tituloTexto(r.descripcion) },
      { label: 'Origen', get: (r) => tituloTexto(r.origen) },
      { label: 'Destino', get: (r) => tituloTexto(r.destino) },
      { label: 'Estado', get: (r) => estadoServicioLabel(r),
        color: (r) => r.estado === 'cancelado' ? 'FFDC2626' : (r.hora_final ? 'FF16A34A' : (r.hora_inicio ? 'FF0E9488' : null)) },
      { label: 'Hora asignada', hora: true, get: (r) => hhmm(r.hora_inicial) },
      { label: 'Hora de inicio (real)', hora: true, get: (r) => hhmm(r.hora_inicio) },
      { label: 'Hora final', hora: true, get: (r) => hhmm(r.hora_final) },
      // Baja como FÓRMULA de Excel (hora final - hora inicio), se recalcula sola y se puede sumar.
      { label: 'Tiempo de recorrido', numFmt: '[h]:mm',
        get: (r) => (r.estado === 'cancelado' ? '' : (r.tiempo || tiempoRecorrido(r.hora_inicial, r.hora_final))),
        formula: ({ fila, r, L }) => {
          if (fila.estado === 'cancelado') return ''
          const ini = L['Hora de inicio (real)'], fin = L['Hora final']
          return `IF(OR(${ini}${r}="",${fin}${r}=""),"",MOD(${fin}${r}-${ini}${r},1))`
        } },
      { label: 'Km recorridos (GPS)', get: (r) => (r.estado === 'cancelado' ? '' : (r.km_recorrido != null && r.km_recorrido !== '' ? Number(r.km_recorrido) : (r.km_gps != null && r.km_gps !== '' ? Number(r.km_gps) : (kmRecorrido(r.km_inicial, r.km_final) || '')))) },
      { label: 'Ver recorrido (mapa)', get: () => 'Ver recorrido', link: (r) => enlaceRecorridoGoogle(r.recorrido_gps) },
      { label: 'Motivo / Novedad', get: (r) => r.estado === 'cancelado' ? (r.motivo_cancelacion || 'Sin especificar') : tituloTexto(r.novedad),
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
            <button onClick={() => setVivoOpen(true)} className="btn-ghost" title="Ver en el mapa los vehículos que están en ruta ahora mismo">🔴 En vivo</button>
            {puedeEditar && <button onClick={() => generarAuto(true)} disabled={genBusy} className="btn-ghost" title="Sube las rutas de los FUEC vigentes (un servicio por día) para la próxima semana">{genBusy ? 'Generando…' : '⚙️ Generar automáticas'}</button>}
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
              {/* MAESTRO-DETALLE: a la izquierda la lista de servicios del día; a la derecha, el detalle. */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                {/* LISTA ("Servicios del día") */}
                <div className="md:col-span-5 lg:col-span-4">
                  <div className="card overflow-hidden p-0">
                    <div className="border-b px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-ink-faint" style={{ borderColor: 'var(--app-line)' }}>
                      Servicios del día · {filtrados.length}
                    </div>
                    <div className="max-h-[74vh] overflow-y-auto p-2.5">
                      {grupos.length === 0 && (
                        <div className="px-3 py-10 text-center text-sm text-ink-soft">
                          {puedeEditar ? 'Sin servicios en este periodo. Usa “+ Servicio” para agregar.' : 'No hay servicios en este periodo.'}
                        </div>
                      )}
                      {grupos.map(([fecha, items]) => (
                        <div key={fecha || 'sin'} className="mb-2">
                          <p className="px-1 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-faint">{fechaCorta(fecha) || 'Sin fecha'}</p>
                          <div className="flex flex-col gap-1.5">
                            {items.map((s) => (
                              <MiniServicio key={s.id} s={s} activo={String(s.id) === String(sel?.id)}
                                reprogramada={reprogramadas.has(String(s.id))} descartada={esDescartada(s)}
                                onClick={() => { setSelId(s.id); if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 767px)').matches) setModalDet(s) }} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* DETALLE (panel fijo, solo en pantallas grandes; en celular se abre en modal) */}
                <div className="hidden md:col-span-7 md:block lg:col-span-8">
                  {sel ? (
                    <div className="card p-5 md:sticky md:top-4">
                      <DetalleContenido s={sel} servPorId={servPorId} />
                      <AccionesDetalle s={sel} puedeEditar={puedeEditar} puedeEliminar={puedeEliminar}
                        yaReprog={reprogramadas.has(String(sel.id))} descartada={esDescartada(sel)}
                        onEditar={() => setModalServ(sel)} onReprogramar={() => reprogramarServicio(sel)} onEliminar={() => borrarServicio(sel.id)} />
                    </div>
                  ) : (
                    <div className="card grid min-h-[200px] place-items-center p-10 text-center text-sm text-ink-soft">
                      Selecciona un servicio de la lista para ver su detalle.
                    </div>
                  )}
                </div>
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
      {modalDet && (
        <ModalDetalleServicio s={modalDet} puedeEditar={puedeEditar} puedeEliminar={puedeEliminar} servPorId={servPorId}
          yaReprog={reprogramadas.has(String(modalDet.id))} descartada={esDescartada(modalDet)}
          onClose={() => setModalDet(null)}
          onEditar={() => { const m = modalDet; setModalDet(null); setModalServ(m) }}
          onReprogramar={() => { const m = modalDet; setModalDet(null); reprogramarServicio(m) }}
          onEliminar={() => { const id = modalDet.id; setModalDet(null); borrarServicio(id) }} />
      )}
      {vivoOpen && <ModalEnVivo vehiculos={vivos} onClose={() => setVivoOpen(false)} />}
    </div>
  )
}

// ---------- Seguimiento EN VIVO (mapa + lista de vehículos en ruta ahora) ----------
function ModalEnVivo({ vehiculos = [], onClose }) {
  const haceTxt = (min) => min == null ? 'sin señal' : (min <= 0 ? 'hace instantes' : min === 1 ? 'hace 1 min' : `hace ${min} min`)
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[92vh] w-full overflow-y-auto rounded-t-3xl p-4 sm:max-w-3xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink">🔴 En vivo</h2>
            <p className="text-xs text-ink-soft">{vehiculos.length} vehículo(s) en ruta ahora · se actualiza cada 15 s</p>
          </div>
          <button onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm font-bold text-ink-soft hover:bg-cloud">✕</button>
        </div>
        {vehiculos.length === 0 ? (
          <div className="grid h-[320px] place-items-center px-6 text-center text-sm text-ink-faint">
            Ningún vehículo está transmitiendo su ubicación ahora.<br />Aparecerán aquí los que tengan un servicio <b>en curso</b> con la app abierta y el GPS activo.
          </div>
        ) : (
          <>
            <Suspense fallback={<div className="grid h-[380px] place-items-center text-sm text-ink-faint">Cargando mapa…</div>}>
              <MapaEnVivo vehiculos={vehiculos} alto={380} />
            </Suspense>
            <div className="mt-3 flex flex-col gap-2">
              {vehiculos.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2" style={{ background: 'var(--app-surface-2)' }}>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink">🚐 {v.placa || 'Vehículo'} <span className="font-normal text-ink-soft">· {v.conductor || 'Sin conductor'}</span></p>
                    <p className="truncate text-xs text-ink-soft">{v.ruta || ''}</p>
                  </div>
                  <span className={`flex-none rounded-full px-2.5 py-1 text-[11px] font-bold ${v.minutos != null && v.minutos <= 2 ? 'bg-mint-500/20 text-mint-600' : 'bg-amber-400/20 text-amber-700'}`}>{haceTxt(v.minutos)}</span>
                </div>
              ))}
            </div>
          </>
        )}
        <p className="mt-3 text-[11px] text-ink-faint">La ubicación llega solo mientras el conductor tiene la app abierta con el GPS encendido. Si bloquea el teléfono, se pausa.</p>
      </div>
    </div>
  )
}

// Estado legible de un servicio (sin "en curso" como botón: eso vive en la app).
function estadoServicio(s) {
  if (s.estado === 'cancelado') return { k: 'cancelado', txt: 'No realizado', icon: '✕', cls: 'bg-coral-400/15 text-coral-500' }
  if (s.hora_final) return { k: 'realizado', txt: 'Realizado', icon: '✓', cls: 'bg-mint-500/15 text-mint-600' }
  if (s.hora_inicio) return { k: 'en_curso', txt: 'En curso', icon: '▶', cls: 'bg-teal-400/20 text-teal-700' }
  return { k: 'pendiente', txt: 'Pendiente', icon: '⏳', cls: 'bg-amber-400/20 text-amber-700' }
}
const EstadoPill = ({ s }) => { const e = estadoServicio(s); return <span className={`pill ${e.cls}`}>{e.icon} {e.txt}</span> }
// Km del servicio: un solo número (odómetro si existe; si no, el estimado por GPS).
function kmServicio(s) {
  const odo = s.km_recorrido != null && s.km_recorrido !== '' ? s.km_recorrido : kmRecorrido(s.km_inicial, s.km_final)
  if (odo !== '' && odo != null) return Number(odo)
  if (s.km_gps != null && s.km_gps !== '') return Number(s.km_gps)
  return null
}
const minutosHHMM = (t) => { if (!t) return 0; const [h, m] = String(t).split(':').map(Number); return (Number.isFinite(h) ? h * 60 : 0) + (Number.isFinite(m) ? m : 0) }

// ---------- Tarjeta compacta de la lista (maestro) ----------
function MiniServicio({ s, activo, onClick, reprogramada = false, descartada = false }) {
  const e = estadoServicio(s)
  const km = kmServicio(s)
  const dur = s.tiempo || tiempoRecorrido(s.hora_inicio || s.hora_inicial, s.hora_final)
  const hora = hhmm(s.hora_inicio) || hhmm(s.hora_inicial)
  return (
    <button onClick={onClick}
      className="w-full rounded-xl border p-3 text-left transition"
      style={{
        borderColor: activo ? 'rgb(var(--brand-400))' : 'var(--app-line)',
        background: activo ? 'rgba(var(--brand-400), .14)' : 'var(--app-surface-2)',
        boxShadow: activo ? '0 0 0 1px rgb(var(--brand-400)) inset' : 'none',
      }}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-display text-sm font-extrabold text-ink">{s.placa || s.ruta || 'Servicio'}</span>
        <span className={`pill flex-none ${e.cls}`}>{e.icon} {e.txt}</span>
      </div>
      <p className="mt-0.5 truncate text-xs text-ink-soft">{(s.origen || '—')} → {(s.destino || '—')}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-ink-faint">
        {hora && <span>🕒 {hora}</span>}
        {km != null && <span>🚍 {km.toLocaleString('es-CO')} km</span>}
        {s.estado !== 'cancelado' && dur && <span>⏱ {dur}</span>}
        {s.auto && <span className="font-bold text-brand-600">⚙️ Auto</span>}
      </div>
      {s.estado === 'cancelado' && reprogramada && <p className="mt-1 text-[11px] font-bold text-amber-700">↻ Reprogramada</p>}
      {s.estado === 'cancelado' && !reprogramada && descartada && <p className="mt-1 text-[11px] font-bold text-ink-faint">↩︎ Dejada cancelada</p>}
    </button>
  )
}

// Casilla de estadística (dark-safe con variables --app-*).
function Tile({ label, value, unit, acento }) {
  return (
    <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface-2)' }}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">{label}</p>
      <p className="mt-0.5 font-display text-lg font-extrabold leading-none text-ink">
        {value}{unit && <span className="ml-1 text-xs font-bold text-ink-soft">{unit}</span>}
      </p>
      {acento && <p className="mt-0.5 text-[10px] font-semibold" style={{ color: 'rgb(var(--brand-400))' }}>{acento}</p>}
    </div>
  )
}

// ---------- Contenido del detalle (compartido por el panel y el modal). Dark-safe. ----------
// Seguimiento EN VIVO dentro del detalle de una ruta en curso (se actualiza cada 15 s).
function DetalleEnVivo({ s }) {
  const [pos, setPos] = useState(null)
  const [ts, setTs] = useState(0)
  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      const p = await posicionRuta(s.id).catch(() => null)
      if (!vivo) return
      setPos(p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) ? p : null)
      setTs(Date.now())
    }
    cargar()
    const it = setInterval(cargar, GPS_INTERVALO_MS)
    return () => { vivo = false; clearInterval(it) }
  }, [s.id])
  const min = pos?.t ? Math.round((ts - new Date(pos.t).getTime()) / 60000) : null
  const haceTxt = min == null ? 'sin señal todavía' : (min <= 0 ? 'hace instantes' : min === 1 ? 'hace 1 min' : `hace ${min} min`)
  return (
    <div className="mt-3">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wide text-ink-faint">🔴 En vivo</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${min != null && min <= 2 ? 'bg-mint-500/20 text-mint-600' : 'bg-amber-400/20 text-amber-700'}`}>{haceTxt}</span>
      </div>
      {pos ? (
        <Suspense fallback={<div className="grid h-[240px] place-items-center rounded-xl text-sm text-ink-faint" style={{ background: 'var(--app-surface-2)' }}>Cargando mapa…</div>}>
          <MapaEnVivo vehiculos={[{ id: s.id, lat: pos.lat, lng: pos.lng, placa: s.placa, conductor: s.conductor_nombre, ruta: s.ruta }]} alto={240} />
        </Suspense>
      ) : (
        <div className="grid h-[160px] place-items-center rounded-xl px-6 text-center text-sm text-ink-faint" style={{ background: 'var(--app-surface-2)' }}>
          Esperando la ubicación del conductor. Aparece cuando tiene la app abierta con el GPS activo.
        </div>
      )}
    </div>
  )
}

function DetalleContenido({ s, servPorId = {} }) {
  const cancelado = s.estado === 'cancelado'
  const km = kmServicio(s)
  const dur = s.tiempo || tiempoRecorrido(s.hora_inicio || s.hora_inicial, s.hora_final)
  const mins = minutosHHMM(dur)
  const velProm = (km != null && mins > 0) ? Math.round(km / (mins / 60)) : null
  const paradas = Array.isArray(s.recorrido_gps) ? paradasGps(s.recorrido_gps) : null
  const tieneGps = Array.isArray(s.recorrido_gps) && s.recorrido_gps.length > 1
  const fmt = (x) => (x == null ? '—' : Number(x).toLocaleString('es-CO'))
  const origenRepro = s.reprograma_de ? servPorId[String(s.reprograma_de)] : null

  return (
    <div>
      {/* Encabezado */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-extrabold leading-tight text-ink">
            {s.placa || 'Servicio'}
            {(s.empresa_cliente || s.origen) && <span className="text-ink-faint"> · </span>}
            <span className="text-ink-soft">{[s.empresa_cliente, s.origen].filter(Boolean).join(' · ')}</span>
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            Servicio del {fechaCorta(s.fecha)}{s.auto ? ' · contrato FUEC' : ''}
          </p>
          {s.ruta && <p className="text-xs text-ink-faint">{s.ruta}</p>}
          {s.auto && <span className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-brand-600" style={{ background: 'rgba(var(--brand-400), .18)' }}>⚙️ Ruta automática (FUEC)</span>}
        </div>
        <EstadoPill s={s} />
      </div>

      {origenRepro && <p className="mt-2 text-xs italic text-ink-faint">↩︎ Reprograma la ruta del {fechaCorta(origenRepro.fecha)} (no realizada)</p>}

      {/* Estadísticas */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Kilómetros" value={cancelado ? '—' : fmt(km)} unit={!cancelado && km != null ? 'km' : ''} acento={!cancelado && km != null && s.km_recorrido == null && s.km_gps != null ? 'por GPS' : ''} />
        <Tile label="Duración" value={cancelado ? '—' : (dur || '—')} />
        <Tile label="Vel. prom" value={cancelado ? '—' : (velProm != null ? velProm : '—')} unit={!cancelado && velProm != null ? 'km/h' : ''} />
        <Tile label="Paradas" value={cancelado ? '—' : (paradas != null ? paradas : '—')} />
      </div>

      {/* EN VIVO: ruta en curso → posición del vehículo en tiempo real */}
      {!cancelado && !!s.hora_inicio && !s.hora_final && <DetalleEnVivo s={s} />}

      {/* Mapa del recorrido GPS */}
      {tieneGps && (
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-ink-faint">🗺️ Recorrido por GPS</span>
            {km != null && <span className="text-xs font-bold tabular-nums text-ink-soft">{km.toLocaleString('es-CO')} km</span>}
          </div>
          <Suspense fallback={<div className="grid h-[240px] place-items-center rounded-xl text-sm text-ink-faint" style={{ background: 'var(--app-surface-2)' }}>Cargando mapa…</div>}>
            <MapaRecorrido puntos={s.recorrido_gps} alto={240} />
          </Suspense>
        </div>
      )}

      {/* Línea de tiempo inicio → fin */}
      <div className="mt-3 rounded-xl border p-3" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface-2)' }}>
        <div className="flex gap-3">
          <div className="flex flex-col items-center pt-1">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-500" />
            <span className="my-0.5 w-px flex-1" style={{ background: 'var(--app-line)' }} />
            <span className="h-2.5 w-2.5 rounded-full bg-coral-500" />
          </div>
          <div className="flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">Inicio</p><p className="text-sm font-semibold text-ink">{s.origen || '—'}</p></div>
              <span className="text-sm font-bold tabular-nums" style={{ color: '#0f766e' }}>{hhmm(s.hora_inicio) || hhmm(s.hora_inicial) || '—'}</span>
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-2">
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">Fin</p><p className="text-sm font-semibold text-ink">{s.destino || '—'}</p></div>
              <span className="text-sm font-bold tabular-nums text-mint-600">{hhmm(s.hora_final) || '—'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Pie: vehículo + conductor */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
        <span>🚐 <b className="text-ink">{s.placa || '—'}</b>{s.clase ? ` · ${s.clase}` : ''}</span>
        <span>👤 <b className="text-ink">{s.conductor_nombre || '—'}</b></span>
      </div>

      {cancelado && s.motivo_cancelacion && <p className="mt-3 rounded-lg px-3 py-2 text-sm font-semibold text-coral-500" style={{ background: 'rgba(248,113,113,.12)' }}>✕ {s.motivo_cancelacion}</p>}
      {!cancelado && s.novedad && s.novedad !== REPROG_DESCARTADA && <p className="mt-3 rounded-lg px-3 py-2 text-sm font-semibold text-amber-700" style={{ background: 'rgba(245,158,11,.14)' }}>⚠ Novedad: {s.novedad}</p>}
    </div>
  )
}

// ---------- Acciones del detalle (editar / reprogramar / eliminar). SIN iniciar/finalizar (app). ----------
function AccionesDetalle({ s, puedeEditar, puedeEliminar, yaReprog = false, descartada = false, onEditar, onReprogramar, onEliminar }) {
  const cancelado = s.estado === 'cancelado'
  const realizado = !cancelado && !!s.hora_final
  const puedeReprog = puedeEditar && cancelado && !yaReprog && !descartada
  const puedeEditarDatos = puedeEditar && !cancelado   // editar datos salvo cancelado
  return (
    <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--app-line)' }}>
      {realizado && <p className="mb-2 rounded-lg px-3 py-2 text-xs font-semibold text-ink-faint" style={{ background: 'var(--app-surface-2)' }}>
        🔒 El inicio y la finalización se registran desde la app del conductor o propietario. Aquí puedes corregir los datos.
      </p>}
      {cancelado && yaReprog && <p className="mb-2 text-xs font-bold text-amber-700">↻ Ya fue reprogramada.</p>}
      {cancelado && !yaReprog && descartada && <p className="mb-2 text-xs font-bold text-ink-faint">↩︎ Dejada cancelada (no se reprograma).</p>}
      <div className="flex flex-wrap gap-2">
        {puedeReprog && <button onClick={onReprogramar} className="flex-1 rounded-xl bg-brand-500 py-2 text-sm font-bold text-white hover:bg-brand-600">🔁 Reprogramar</button>}
        {puedeEditarDatos && <button onClick={onEditar} className="flex-1 rounded-xl border py-2 text-sm font-bold text-brand-600 hover:bg-brand-50" style={{ borderColor: 'var(--app-line)' }}>✎ Editar datos</button>}
        {puedeEliminar && <button onClick={onEliminar} className="flex-none rounded-xl border border-coral-400 px-4 py-2 text-sm font-bold text-coral-500 hover:bg-coral-400/10" title="Eliminar ruta">🗑️ Eliminar</button>}
      </div>
    </div>
  )
}

// ---------- Modal del detalle (solo celular: el escritorio usa el panel lateral) ----------
function ModalDetalleServicio({ s, puedeEditar, puedeEliminar, servPorId, yaReprog, descartada, onClose, onEditar, onReprogramar, onEliminar }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="card max-h-[92vh] w-full overflow-y-auto rounded-t-3xl p-5 sm:max-w-lg sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <DetalleContenido s={s} servPorId={servPorId} />
        <AccionesDetalle s={s} puedeEditar={puedeEditar} puedeEliminar={puedeEliminar} yaReprog={yaReprog} descartada={descartada}
          onEditar={onEditar} onReprogramar={onReprogramar} onEliminar={onEliminar} />
        <button onClick={onClose} className="mt-2 w-full rounded-xl py-2 text-sm font-bold text-ink-soft" style={{ background: 'var(--app-surface-2)' }}>Cerrar</button>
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
