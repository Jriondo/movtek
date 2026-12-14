import { useEffect, useMemo, useState } from 'react'
import {
  listCobros, saveCobro, deleteCobro, generarCobrosMesManual, autoGenerarCobrosSiToca,
  listVehiculos, listPropietarios, nombrePropietario, saveEmpresa, saveVehiculo,
  periodoActual, periodoLabel, cobroVencido, fechaLocalISO, propietarioTieneVehiculo,
  getAdminAnual, setAdminAnual, listAdminAnual, registrarAbono, darPlazoCobro, saldoCobro,
  solicitarPlazoCobro, resolverSolicitudPlazo, solicitudesPlazo, solicitudPlazoPendiente,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import { descargarComprobanteCobro } from '../lib/comprobante'
import { subirComprobantePago } from '../lib/storage'
import EscanearModal from '../components/EscanearModal'
import BotonExcel from '../components/BotonExcel'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'

const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const METODOS = ['Efectivo', 'Transferencia', 'Nequi', 'Daviplata', 'Otro']
// Para los campos de dinero: deja solo dígitos y los muestra con separador de miles (220.000).
const soloDigitos = (v) => String(v ?? '').replace(/[^\d]/g, '')
const miles = (v) => { const n = soloDigitos(v); return n ? Number(n).toLocaleString('es-CO') : '' }
// Campo de dinero con "$" al frente y separador de miles automático.
function InputPeso({ value, onChange, className = '', autoFocus = false }) {
  return (
    <div className="relative mt-1">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-bold text-ink-faint">$</span>
      <input inputMode="numeric" autoFocus={autoFocus} className={`input pl-7 ${className}`}
        value={miles(value)} onChange={(e) => onChange(soloDigitos(e.target.value))} />
    </div>
  )
}

// Abonos de un cobro (si es viejo y no tiene abonos[], usa fecha_pago/metodo como un abono).
function abonosDe(c) {
  if (Array.isArray(c?.abonos) && c.abonos.length) return c.abonos
  if ((c?.estado || '') === 'pagado' && c?.fecha_pago) return [{ fecha: c.fecha_pago, monto: Number(c.monto) || 0, metodo: c.metodo || '' }]
  return []
}
// Rango [desde, hasta] (ISO) para hoy / semana (lun-dom) / mes / año actual.
function boundsRango(r) {
  const hoy = fechaLocalISO()
  if (r === 'semana') {
    const d = new Date(hoy + 'T12:00:00'); const off = (d.getDay() + 6) % 7
    const lun = new Date(d); lun.setDate(d.getDate() - off)
    const dom = new Date(lun); dom.setDate(lun.getDate() + 6)
    const iso = (x) => x.toISOString().slice(0, 10)
    return [iso(lun), iso(dom)]
  }
  if (r === 'mes') return [hoy.slice(0, 7) + '-01', hoy.slice(0, 7) + '-31']
  if (r === 'anio') return [hoy.slice(0, 4) + '-01-01', hoy.slice(0, 4) + '-12-31']
  return [hoy, hoy] // hoy
}
const labelRango = (r) => r === 'semana' ? 'esta semana' : r === 'mes' ? 'este mes' : r === 'anio' ? 'este año' : 'hoy'

// La nota puede estar en el cobro (cuando lo edita el admin) o en los abonos (cuando se
// registra el pago). Las juntamos para que SIEMPRE aparezca en el Excel y el informe.
function notaDe(c) {
  const notas = []
  if (c?.nota) notas.push(c.nota)
  for (const a of (Array.isArray(c?.abonos) ? c.abonos : [])) if (a?.nota) notas.push(a.nota)
  return [...new Set(notas)].join(' · ')
}

// Texto del estado (para Excel e informe), distinguiendo "Con plazo" de "Vencido".
function estadoTexto(c) {
  if (saldoCobro(c) <= 0) return 'Pagado'
  if ((Number(c.abonado) || 0) > 0) return 'Abono parcial'
  if (c.plazo_hasta && fechaLocalISO() <= String(c.plazo_hasta)) return 'Con plazo'
  if (cobroVencido(c)) return 'Vencido'
  return 'Pendiente'
}
function estadoColorXlsx(c) {
  if (saldoCobro(c) <= 0) return 'FF16A34A'
  if ((Number(c.abonado) || 0) > 0) return 'FF0284C7'
  if (c.plazo_hasta && fechaLocalISO() <= String(c.plazo_hasta)) return 'FF7C3AED'
  if (cobroVencido(c)) return 'FFDC2626'
  return 'FFB45309'
}

export default function Cobros() {
  const { empresa, recargarEmpresas } = useEmpresa() || {}
  const { esAdmin, rol, esPropietario, esContabilidad, propietarioId, nombreUsuario } = useAuth()
  // Gestionar = editar/eliminar/generar/bloqueo: SOLO superadmin y administrador.
  const puedeGestionar = esAdmin || rol === 'admin_empresa'
  // Registrar (subir) un pago: superadmin, administrador y contabilidad.
  // Contabilidad solo puede subir pagos; no edita ni elimina.
  const puedeRegistrarPago = puedeGestionar || esContabilidad
  const [modoBloqueo, setModoBloqueo] = useState(empresa?.fuec_bloqueo_modo || 'off')
  useEffect(() => { setModoBloqueo(empresa?.fuec_bloqueo_modo || 'off') }, [empresa?.fuec_bloqueo_modo])

  async function cambiarModoBloqueo(m) {
    setModoBloqueo(m)
    await saveEmpresa({ id: empresa.id, fuec_bloqueo_modo: m }).catch(() => {})
    await recargarEmpresas?.()
  }
  async function toggleVehiculoBloqueo(v, on) {
    setVehiculos((vs) => vs.map((x) => (String(x.id) === String(v.id) ? { ...x, bloquear_fuec_mora: on } : x)))
    await saveVehiculo({ id: v.id, empresa_id: v.empresa_id, placa: v.placa, bloquear_fuec_mora: on }).catch(() => {})
  }

  const [vista, setVista] = useState('mes')     // 'mes' | 'anio'
  const [periodo, setPeriodo] = useState(periodoActual())
  const [anio, setAnio] = useState(() => periodoActual().slice(0, 4))
  const [estado, setEstado] = useState('')      // '' | pendiente | pagado
  const [qPlaca, setQPlaca] = useState('')      // filtro por vehículo (placa o propietario)
  const [cobros, setCobros] = useState([])
  const [vehiculos, setVehiculos] = useState([])
  const [propietarios, setPropietarios] = useState([])
  const [cargando, setCargando] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [modal, setModal] = useState(null)        // cobro a crear/editar
  const [modalPago, setModalPago] = useState(null)   // cobro para registrar pago/abono
  const [modalPlazo, setModalPlazo] = useState(null) // cobro para dar plazo (solo administrativo)
  const [modalSolicitar, setModalSolicitar] = useState(null) // cobro: contabilidad pide plazo
  const [modalResolver, setModalResolver] = useState(null)   // cobro: administrativo revisa solicitud
  const [rangoPago, setRangoPago] = useState('hoy')  // vista "Pagos": hoy | semana | mes

  // Valor de administración por año (lo fija el administrativo).
  const anioAhora = String(periodoActual()).slice(0, 4)
  const [adminAnio, setAdminAnio] = useState(anioAhora)
  const [adminValor, setAdminValor] = useState('')        // lo que se está escribiendo
  const [adminGuardado, setAdminGuardado] = useState(0)   // lo que ya está guardado (para mostrar)
  const [editandoAdmin, setEditandoAdmin] = useState(false)
  const [adminGuardando, setAdminGuardando] = useState(false)
  const [adminLista, setAdminLista] = useState([])
  const ANIOS = (() => { const b = Number(anioAhora); const a = []; for (let y = b - 2; y <= b + 3; y++) a.push(String(y)); return a })()

  useEffect(() => {
    if (!empresa?.id) { setAdminValor(''); setAdminGuardado(0); return }
    getAdminAnual({ empresaId: empresa.id, anio: adminAnio })
      .then((v) => { setAdminGuardado(Number(v) || 0); setAdminValor(v ? String(v) : '') })
      .catch(() => {})
  }, [empresa?.id, adminAnio])

  async function cargarAdminLista() {
    if (!empresa?.id) { setAdminLista([]); return }
    setAdminLista(await listAdminAnual({ empresaId: empresa.id }).catch(() => []))
  }
  useEffect(() => { cargarAdminLista() }, [empresa?.id])

  async function guardarAdmin() {
    if (!puedeGestionar || !empresa?.id) return
    setAdminGuardando(true); setMsg('')
    try {
      await setAdminAnual({ empresaId: empresa.id, anio: adminAnio, valor: adminValor })
      setAdminGuardado(Number(adminValor) || 0)
      await cargarAdminLista()
      setMsg(`✅ Administración ${adminAnio}: ${money(adminValor)} al mes. Se usará al generar los cobros de ese año.`)
    } catch (e) { setMsg('⚠️ No se pudo guardar el valor de administración. ' + (e?.message || '')) }
    setAdminGuardando(false)
  }

  async function cargar() {
    setCargando(true)
    // Generación automática del mes (solo admin): si aún no se han generado, los crea.
    if (puedeGestionar && empresa?.id) await autoGenerarCobrosSiToca(empresa).catch(() => {})
    // 'plazo' y 'vencido' no son estados de la base: se cargan todos y se filtran en pantalla.
    const estadoQuery = (estado === 'pendiente' || estado === 'pagado') ? estado : ''
    // Por mes: un periodo exacto. Por año: todos los del año elegido. Pagos: todos (se filtra por fecha de pago).
    const cobrosP = (vista === 'anio')
      ? listCobros({ empresaId: empresa?.id, estado: estadoQuery }).then((arr) => (arr || []).filter((c) => (c.periodo || '').startsWith(`${anio}-`))).catch(() => [])
      : (vista === 'pagos')
        ? listCobros({ empresaId: empresa?.id }).catch(() => [])
        : listCobros({ empresaId: empresa?.id, periodo, estado: estadoQuery }).catch(() => [])
    // Vehículos, propietarios y cobros EN PARALELO (los tres son independientes).
    const [vs, props, csRaw] = await Promise.all([
      listVehiculos({ empresaId: empresa?.id }).catch(() => []),
      listPropietarios({ empresaId: empresa?.id }).catch(() => []),
      cobrosP,
    ])
    setVehiculos(vs)
    setPropietarios(props)
    let cs = csRaw
    // El propietario/tenedor solo ve los cobros de SUS vehículos.
    if (esPropietario && propietarioId) {
      const mios = new Set(vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)).map((v) => String(v.id)))
      cs = cs.filter((c) => mios.has(String(c.vehiculo_id)))
    }
    setCobros(cs)
    setCargando(false)
  }
  useEffect(() => { cargar() }, [empresa?.id, vista, periodo, anio, estado])

  const nombreProp = (id) => {
    const p = propietarios.find((x) => String(x.id) === String(id))
    return p ? nombrePropietario(p) : '—'
  }

  const filtrados = useMemo(() => {
    let base = cobros
    // Vista "Pagos": deja solo los cobros con un pago dentro del rango (hoy/semana/mes),
    // y anota cuánto se pagó en ese rango (_pagRango) para mostrarlo.
    if (vista === 'pagos') {
      const [d0, d1] = boundsRango(rangoPago)
      base = cobros.map((c) => {
        const items = abonosDe(c).filter((a) => a.fecha >= d0 && a.fecha <= d1)
        const total = items.reduce((s, a) => s + (Number(a.monto) || 0), 0)
        return { ...c, _pagRango: total, _pagItems: items }
      }).filter((c) => c._pagRango > 0)
    }
    // Filtros especiales que no vienen de la base: "Con plazo" y "Vencidos".
    if (vista !== 'pagos') {
      if (estado === 'plazo') base = base.filter((c) => !!c.plazo_hasta && saldoCobro(c) > 0)
      else if (estado === 'vencido') base = base.filter((c) => saldoCobro(c) > 0 && cobroVencido(c))
    }
    const t = qPlaca.trim().toLowerCase()
    if (!t) return base
    return base.filter((c) => (c.placa || '').toLowerCase().includes(t) || nombreProp(c.propietario_id).toLowerCase().includes(t))
  }, [cobros, qPlaca, propietarios, vista, rangoPago, estado])

  const resumen = useMemo(() => {
    let pend = 0, pagado = 0, venc = 0, enRango = 0
    for (const c of filtrados) {
      enRango += Number(c._pagRango) || 0
      const saldo = saldoCobro(c)
      if ((c.estado || 'pendiente') === 'pagado' || saldo <= 0) pagado += Number(c.abonado ?? c.monto) || 0
      else { pagado += Number(c.abonado) || 0; pend += saldo; if (cobroVencido(c)) venc++ }
    }
    return { pend, pagado, venc, enRango }
  }, [filtrados])

  async function generar() {
    if (!puedeGestionar) return
    setBusy(true); setMsg('')
    const r = await generarCobrosMesManual({ empresaId: empresa?.id, periodo }).catch(() => null)
    setBusy(false)
    if (r) { setMsg(`✅ Se generaron ${r.creados} cobro(s) para ${periodoLabel(periodo)}.`); cargar() }
    else setMsg('⚠️ No se pudieron generar los cobros.')
  }

  async function borrar(c) {
    if (!confirm(`¿Eliminar el cobro de ${c.placa} (${periodoLabel(c.periodo)})?`)) return
    await deleteCobro(c.id); cargar()
  }

  function exportarExcel() {
    if (!filtrados.length) { alert('No hay movimientos para exportar en este filtro.'); return }
    // Vista "Pagos": una fila por cada pago hecho dentro del rango (hoy/semana/mes).
    if (vista === 'pagos') {
      const filas = []
      for (const c of filtrados) for (const a of (c._pagItems || [])) filas.push({ ...c, _a: a })
      filas.sort((x, y) => (x._a.fecha || '').localeCompare(y._a.fecha || ''))
      const cols = [
        { label: 'Fecha de pago', get: (c) => c._a.fecha || '' },
        { label: 'Placa', get: (c) => c.placa || '' },
        { label: 'Propietario', get: (c) => nombreProp(c.propietario_id) },
        { label: 'Mes del cobro', get: (c) => periodoLabel(c.periodo) },
        { label: 'Valor pagado', get: (c) => Number(c._a.monto) || 0 },
        { label: 'Método', get: (c) => c._a.metodo || '' },
        { label: 'Nota', get: (c) => c._a.nota || '' },
        { label: 'Soporte', get: (c) => c._a.soporte || c.comprobante_url || '' },
      ]
      descargarExcel(`Pagos_${rangoPago}_${fechaLocalISO()}`, cols, filas, `PAGOS · ${labelRango(rangoPago).toUpperCase()}`, { empresa })
      return
    }
    const cols = [
      { label: 'Mes', get: (c) => periodoLabel(c.periodo) },
      { label: 'Placa', get: (c) => c.placa || '' },
      { label: 'Propietario', get: (c) => nombreProp(c.propietario_id) },
      { label: 'Concepto', get: (c) => c.concepto || 'Mensualidad' },
      { label: 'Monto', get: (c) => Number(c.monto) || 0 },
      { label: 'Abonado', get: (c) => Number(c.abonado) || 0 },
      { label: 'Saldo', get: (c) => saldoCobro(c) },
      { label: 'Estado', get: (c) => estadoTexto(c), color: (c) => estadoColorXlsx(c) },
      { label: 'Fecha de pago', get: (c) => c.fecha_pago || '' },
      { label: 'Método', get: (c) => c.metodo || '' },
      { label: 'Plazo hasta', get: (c) => c.plazo_hasta || '' },
      { label: 'Nota del plazo', get: (c) => c.plazo_nota || '' },
      { label: 'Nota', get: (c) => notaDe(c) },
      { label: 'Soporte', get: (c) => c.comprobante_url || '' },
    ]
    const titulo = vista === 'anio' ? `COBROS · Año ${anio}` : `COBROS · ${periodoLabel(periodo)}`
    descargarExcel(`Cobros_${vista === 'anio' ? anio : periodo}`, cols, filtrados, titulo, { empresa })
  }

  // Informe bien presentado (PDF) del filtro actual.
  async function descargarInforme() {
    if (!filtrados.length) { alert('No hay movimientos para el informe en este filtro.'); return }
    try {
      const { descargarInformeCobros } = await import('../lib/informeCobros')
      const ambito = vista === 'pagos'
        ? `Pagos ${labelRango(rangoPago)}`
        : vista === 'anio' ? `Año ${anio}` : periodoLabel(periodo)
      await descargarInformeCobros({
        empresa, vista, ambito, rangoPago,
        filas: filtrados, resumen, nombreProp, periodoLabel, cobroVencido, saldoCobro,
        estadoTexto, notaDe,
      })
    } catch (e) { alert('No se pudo generar el informe. ' + (e?.message || '')) }
  }
  async function guardar(data) {
    await saveCobro({ ...data, empresa_id: empresa?.id }).catch((e) => alert('No se pudo guardar. ' + (e?.message || '')))
    // Al registrar un pago, emite el comprobante (factura) automáticamente.
    if ((data.estado || '') === 'pagado') {
      try { await descargarComprobanteCobro(empresa, data, nombreProp(data.propietario_id)) } catch {}
    }
    setModal(null); cargar()
  }

  // Registrar un ABONO (pago parcial o total) y repartirlo (deudas → mes → futuros).
  async function guardarAbono({ monto, fecha, metodo, nota, soporte }) {
    const c = modalPago; if (!c) return
    try {
      const r = await registrarAbono({ empresaId: empresa?.id, cobroId: c.id, monto, fecha, metodo, nota, soporte })
      const total = Math.round(Number(monto) || 0)
      const detalle = r.aplicado.map((a) => `${periodoLabel(a.periodo)} ${money(a.monto)}${a.nuevo ? ' (adelantado)' : ''}`).join(' · ')
      // Comprobante del pago: total entregado + a qué meses se aplicó.
      try {
        await descargarComprobanteCobro(
          empresa,
          { ...c, monto: total, fecha_pago: fecha, metodo, nota: `Aplicado a: ${detalle || '—'}${r.sobrante > 0 ? ` · Sin aplicar ${money(r.sobrante)}` : ''}` },
          nombreProp(c.propietario_id),
        )
      } catch {}
      setModalPago(null)
      setMsg(`✅ Pago de ${money(total)} registrado. ${detalle}${r.sobrante > 0 ? ` · Queda sin aplicar ${money(r.sobrante)} (no hay valor de administración para más meses).` : ''}`)
      cargar()
    } catch (e) { alert('No se pudo registrar el pago. ' + (e?.message || '')) }
  }

  // Dar / quitar un PLAZO (solo administrativo). hasta='' quita el plazo.
  async function guardarPlazo({ hasta, nota }) {
    const c = modalPlazo; if (!c) return
    try {
      await darPlazoCobro({ cobroId: c.id, empresaId: empresa?.id, placa: c.placa, hasta, nota })
      setModalPlazo(null)
      setMsg(hasta ? `✅ Plazo concedido a ${c.placa} hasta ${hasta}.` : `✅ Plazo retirado de ${c.placa}.`)
      cargar()
    } catch (e) { alert('No se pudo guardar el plazo. ' + (e?.message || '')) }
  }

  // Contabilidad SOLICITA un plazo al administrativo (queda pendiente de aprobación).
  async function enviarSolicitud({ hasta, nota }) {
    const c = modalSolicitar; if (!c) return
    try {
      await solicitarPlazoCobro({ cobro: c, empresaId: empresa?.id, hasta, nota, por: nombreUsuario || 'Contabilidad' })
      setModalSolicitar(null)
      setMsg(`✅ Solicitud de plazo enviada para ${c.placa}. El administrador la revisará.`)
      cargar()
    } catch (e) { alert('No se pudo enviar la solicitud. ' + (e?.message || '')) }
  }

  // El administrativo APRUEBA o RECHAZA (con motivo) una solicitud de plazo.
  async function resolverSolicitud({ solicitudId, aprobar, motivo }) {
    const c = modalResolver; if (!c) return
    try {
      await resolverSolicitudPlazo({ cobro: c, empresaId: empresa?.id, solicitudId, aprobar, motivo, revisor: nombreUsuario || 'Administrador' })
      setModalResolver(null)
      setMsg(aprobar ? `✅ Solicitud aprobada: plazo concedido a ${c.placa}.` : `✅ Solicitud rechazada para ${c.placa}.`)
      cargar()
    } catch (e) { alert('No se pudo resolver la solicitud. ' + (e?.message || '')) }
  }

  // Badge de estado: todos con el MISMO formato (punto + texto), para que se vean parejos.
  const Punto = ({ color }) => <span className="h-2 w-2 flex-none rounded-full" style={{ background: color }} />
  const estadoBadge = (c) => {
    const saldo = saldoCobro(c)
    if ((c.estado || 'pendiente') === 'pagado' || saldo <= 0)
      return <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-500/15 px-2.5 py-1 text-xs font-bold text-mint-600"><Punto color="#16a34a" />Pagado</span>
    if ((Number(c.abonado) || 0) > 0)
      return <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-700"><Punto color="#0ea5e9" />Abono parcial</span>
    if (cobroVencido(c))
      return <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-400/15 px-2.5 py-1 text-xs font-bold text-coral-500"><Punto color="#ef4444" />Vencido</span>
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700"><Punto color="#f59e0b" />Pendiente</span>
  }
  // Texto del plazo concedido (se muestra bajo el estado y se quita solo al pagar).
  const plazoInfo = (c) => {
    if (saldoCobro(c) <= 0 || !c.plazo_hasta) return null
    const vigente = fechaLocalISO() <= String(c.plazo_hasta)
    return (
      <span className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${vigente ? 'text-violet-600' : 'text-coral-500'}`}>
        ⏳ Plazo {vigente ? 'hasta' : 'venció el'} {c.plazo_hasta}{c.plazo_nota ? ` · ${c.plazo_nota}` : ''}
      </span>
    )
  }
  // Estado de la última solicitud de plazo (pendiente / aprobada / rechazada).
  const solicitudInfo = (c) => {
    const lista = solicitudesPlazo(c)
    if (!lista.length) return null
    const ult = lista[lista.length - 1]
    if (ult.estado === 'pendiente')
      return <span className="mt-1 block text-[11px] font-semibold text-amber-600">📩 Solicitud de plazo pendiente{ult.por ? ` · ${ult.por}` : ''}</span>
    if (ult.estado === 'rechazada')
      return <span className="mt-1 block text-[11px] font-semibold text-coral-500">❌ Solicitud rechazada{ult.motivo_rechazo ? ` · ${ult.motivo_rechazo}` : ''}</span>
    return null
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ink">💵 Cobros</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {puedeGestionar ? 'Los cobros del mes se generan automáticamente por vehículo. Registra pagos, elimina los que no apliquen y controla los pendientes.' : 'Tus cuotas mensuales: lo que has pagado y lo que está pendiente.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BotonExcel onClick={exportarExcel}>Excel</BotonExcel>
          <button onClick={descargarInforme} className="btn-ghost" title="Descarga un informe en PDF, bien presentado">📄 Informe</button>
          {puedeGestionar && <>
            <button onClick={() => setModal({ periodo })} className="btn-ghost">+ Nuevo cobro</button>
            <button onClick={generar} disabled={busy} className="btn-ghost" title="Crea los cobros que falten del mes (por si agregaste vehículos nuevos)">{busy ? 'Generando…' : `↻ Generar faltantes`}</button>
          </>}
        </div>
      </div>

      {msg && <p className="rounded-xl bg-cloud px-4 py-2.5 text-sm font-semibold text-ink">{msg}</p>}

      {/* Bloqueo de FUEC por mora */}
      {puedeGestionar && (
        <div className="card p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-ink">🔒 Bloquear FUEC por mora</p>
              <p className="text-xs text-ink-soft">Si el vehículo tiene cobros vencidos, no podrá generar FUEC hasta ponerse al día.</p>
            </div>
            <select className="input ml-auto w-auto" value={modoBloqueo} onChange={(e) => cambiarModoBloqueo(e.target.value)}>
              <option value="off">Desactivado</option>
              <option value="todos">Todo el parque automotor</option>
              <option value="seleccion">Solo vehículos seleccionados</option>
            </select>
          </div>
          {modoBloqueo === 'seleccion' && (
            <div className="mt-3 border-t border-cloud-line pt-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-faint">Vehículos con bloqueo activo</p>
              <div className="flex flex-wrap gap-2">
                {vehiculos.map((v) => (
                  <label key={v.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold ${v.bloquear_fuec_mora ? 'border-brand-400 bg-brand-50 text-brand-600' : 'border-cloud-line text-ink-soft'}`}>
                    <input type="checkbox" checked={!!v.bloquear_fuec_mora} onChange={(e) => toggleVehiculoBloqueo(v, e.target.checked)} />
                    {v.placa}
                  </label>
                ))}
                {vehiculos.length === 0 && <span className="text-sm text-ink-faint">No hay vehículos.</span>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Valor de administración (solo administrativo) */}
      {puedeGestionar && (
        <div className="card p-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-display text-sm font-bold text-ink">🏦 Valor de administración</p>
            <button onClick={() => setEditandoAdmin((v) => !v)} className="btn-primary ml-auto">
              {editandoAdmin ? 'Cerrar' : '✏️ Cambiar valor'}
            </button>
          </div>

          {editandoAdmin && (
            <div className="mt-4 flex flex-col gap-4">
              {/* Tabla con todos los valores por año */}
              <div className="overflow-x-auto rounded-xl border border-cloud-line">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-cloud text-left text-xs uppercase tracking-wide text-ink-faint">
                      <th className="px-3 py-2">Año</th>
                      <th className="px-3 py-2">Valor mensual por vehículo</th>
                      <th className="px-3 py-2 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminLista.length === 0 && (
                      <tr><td colSpan={3} className="px-3 py-4 text-center text-ink-faint">Aún no hay valores registrados.</td></tr>
                    )}
                    {adminLista.map((r) => (
                      <tr key={r.anio} className={`border-t border-cloud-line ${String(r.anio) === String(adminAnio) ? 'bg-brand-50' : ''}`}>
                        <td className="px-3 py-2 font-semibold text-ink">{r.anio}</td>
                        <td className="px-3 py-2 text-ink">{money(r.valor)}</td>
                        <td className="px-3 py-2 text-right">
                          <button onClick={() => setAdminAnio(String(r.anio))} className="text-sm font-semibold text-brand-500 hover:underline">Editar</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Agregar / actualizar un año */}
              <div className="flex flex-wrap items-end gap-3 border-t border-cloud-line pt-3">
                <div>
                  <span className="label">Año</span>
                  <select className="input mt-1 w-auto" value={adminAnio} onChange={(e) => setAdminAnio(e.target.value)}>
                    {ANIOS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <span className="label">Valor mensual por vehículo</span>
                  <InputPeso value={adminValor} onChange={setAdminValor} className="w-44" />
                </div>
                <div className="ml-auto">
                  <button onClick={guardarAdmin} disabled={adminGuardando} className="btn-primary">{adminGuardando ? 'Guardando…' : '💾 Guardar'}</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filtros */}
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <div>
          <label className="label">Ver por</label>
          <select className="input mt-1 w-auto" value={vista} onChange={(e) => setVista(e.target.value)}>
            <option value="mes">Mes</option>
            <option value="anio">Año completo</option>
            <option value="pagos">Quién pagó (por fecha)</option>
          </select>
        </div>
        {vista === 'pagos' ? (
          <div>
            <label className="label">Pagos de</label>
            <select className="input mt-1 w-auto" value={rangoPago} onChange={(e) => setRangoPago(e.target.value)}>
              <option value="hoy">Hoy</option>
              <option value="semana">Esta semana</option>
              <option value="mes">Este mes</option>
              <option value="anio">Este año</option>
            </select>
          </div>
        ) : vista === 'mes' ? (
          <div>
            <label className="label">Mes</label>
            <input type="month" className="input mt-1 w-auto" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />
          </div>
        ) : (
          <div>
            <label className="label">Año</label>
            <input type="number" min="2020" max="2100" className="input mt-1 w-28" value={anio} onChange={(e) => setAnio(e.target.value)} />
          </div>
        )}
        {vista !== 'pagos' && (
          <div>
            <label className="label">Estado</label>
            <select className="input mt-1 w-auto" value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="">Todos</option>
              <option value="pendiente">Pendientes</option>
              <option value="pagado">Pagados</option>
              <option value="plazo">Con plazo (aplazados)</option>
              <option value="vencido">Vencidos</option>
            </select>
          </div>
        )}
        <div>
          <label className="label">Vehículo</label>
          <input className="input mt-1 w-auto" autoComplete="off" value={qPlaca} onChange={(e) => setQPlaca(e.target.value)} placeholder="Placa o propietario…" />
        </div>
        <div className="ml-auto flex flex-wrap gap-2 text-xs font-bold">
          {vista === 'pagos' ? (
            <span className="rounded-full bg-mint-500/15 px-2.5 py-1 text-mint-600">Pagado {labelRango(rangoPago)}: {money(resumen.enRango)}</span>
          ) : (<>
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-700">Pendiente: {money(resumen.pend)}</span>
            <span className="rounded-full bg-mint-500/15 px-2.5 py-1 text-mint-600">Pagado: {money(resumen.pagado)}</span>
            {resumen.venc > 0 && <span className="rounded-full bg-coral-400/15 px-2.5 py-1 text-coral-500">{resumen.venc} vencido(s)</span>}
          </>)}
        </div>
      </div>

      {/* Tabla */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-cloud text-left text-xs uppercase tracking-wide text-ink-soft">
            <tr>
              <th className="px-3 py-2.5">Placa</th>
              <th className="px-3 py-2.5">Propietario</th>
              <th className="px-3 py-2.5">Mes</th>
              <th className="px-3 py-2.5">Concepto</th>
              <th className="px-3 py-2.5">Monto</th>
              <th className="px-3 py-2.5">Estado</th>
              <th className="px-3 py-2.5">Pago</th>
              {puedeRegistrarPago && <th className="px-3 py-2.5"></th>}
            </tr>
          </thead>
          <tbody>
            {cargando ? (
              <tr><td colSpan={puedeRegistrarPago ? 8 : 7} className="px-3 py-8 text-center text-ink-faint">Cargando…</td></tr>
            ) : filtrados.length === 0 ? (
              <tr><td colSpan={puedeRegistrarPago ? 8 : 7} className="px-3 py-8 text-center text-ink-faint">{qPlaca ? `Ningún cobro coincide con “${qPlaca}”.` : `No hay cobros en ${vista === 'anio' ? `el año ${anio}` : periodoLabel(periodo)}.`}</td></tr>
            ) : filtrados.map((c) => {
              const saldo = saldoCobro(c)
              const abonado = Number(c.abonado) || 0
              const pagado = (c.estado || 'pendiente') === 'pagado' || saldo <= 0
              const solPend = solicitudPlazoPendiente(c)
              return (
              <tr key={c.id} className="border-t border-cloud-line align-top">
                <td className="px-3 py-2.5 font-semibold">{c.placa || '—'}</td>
                <td className="px-3 py-2.5">{nombreProp(c.propietario_id)}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{periodoLabel(c.periodo)}</td>
                <td className="px-3 py-2.5">{c.concepto || 'Mensualidad'}</td>
                <td className="px-3 py-2.5 tabular-nums font-semibold">
                  {money(c.monto)}
                  {!pagado && abonado > 0 && <span className="block text-[11px] font-semibold text-sky-600">Abonado {money(abonado)} · falta {money(saldo)}</span>}
                </td>
                <td className="px-3 py-2.5">{estadoBadge(c)}{plazoInfo(c)}{solicitudInfo(c)}</td>
                <td className="px-3 py-2.5 text-ink-soft">
                  {vista === 'pagos' ? (
                    <span className="inline-flex flex-col gap-0.5 text-xs">
                      <b className="text-mint-600">{money(c._pagRango)}</b>
                      {(c._pagItems || []).map((a, i) => (
                        <span key={i} className="text-ink-faint">
                          {a.fecha}{a.metodo ? ` · ${a.metodo}` : ''}
                          {a.soporte && <a href={a.soporte} target="_blank" rel="noreferrer" className="ml-1 font-bold text-brand-600 hover:underline">📎 soporte</a>}
                        </span>
                      ))}
                    </span>
                  ) : (abonado > 0)
                    ? <span className="inline-flex flex-wrap items-center gap-2">{`${c.fecha_pago || ''}${c.metodo ? ` · ${c.metodo}` : ''}`}
                        <button onClick={() => descargarComprobanteCobro(empresa, { ...c, monto: pagado ? c.monto : abonado }, nombreProp(c.propietario_id))} title="Descargar / imprimir comprobante" className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-100">🧾 Imprimir</button>
                        {c.comprobante_url && <a href={c.comprobante_url} target="_blank" rel="noreferrer" title="Ver soporte de pago adjunto" className="inline-flex items-center gap-1 rounded-lg bg-mint-500/10 px-2 py-1 text-xs font-bold text-mint-700 hover:bg-mint-500/20">📎 Ver soporte</a>}
                      </span>
                    : '—'}
                </td>
                {puedeRegistrarPago && (
                  <td className="px-3 py-2.5">
                    <div className="ml-auto flex w-[138px] flex-col gap-1.5">
                      {!pagado && (
                        <button onClick={() => setModalPago(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-mint-500/40 px-2 py-1.5 text-xs font-bold text-mint-600 transition hover:bg-mint-500/10">✓ Registrar pago</button>
                      )}
                      {/* Administrativo: revisar solicitud de plazo pendiente (contabilidad la pidió) */}
                      {puedeGestionar && !pagado && solPend && (
                        <button onClick={() => setModalResolver(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-2 py-1.5 text-xs font-bold text-amber-700 transition hover:bg-amber-100">📩 Revisar solicitud</button>
                      )}
                      {puedeGestionar && !pagado && <button onClick={() => setModalPlazo(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-300 px-2 py-1.5 text-xs font-bold text-violet-600 transition hover:bg-violet-50">⏳ {c.plazo_hasta ? 'Cambiar plazo' : 'Dar plazo'}</button>}
                      {/* Contabilidad: solicitar plazo al administrativo */}
                      {esContabilidad && !puedeGestionar && !pagado && (
                        solPend
                          ? <span className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs font-bold text-amber-600">📩 Solicitud enviada</span>
                          : <button onClick={() => setModalSolicitar(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-300 px-2 py-1.5 text-xs font-bold text-violet-600 transition hover:bg-violet-50">⏳ Solicitar plazo</button>
                      )}
                      {/* Ver historial de solicitudes de plazo (si existe alguna) */}
                      {solicitudesPlazo(c).length > 0 && <button onClick={() => setModalResolver(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cloud-line px-2 py-1.5 text-[11px] font-bold text-ink-soft transition hover:bg-cloud">🕘 Historial de plazos</button>}
                      {puedeGestionar && <button onClick={() => setModal(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cloud-line px-2 py-1.5 text-xs font-bold text-brand-600 transition hover:bg-brand-50 hover:border-brand-300">✎ Editar</button>}
                      {puedeGestionar && <button onClick={() => borrar(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-coral-400/40 px-2 py-1.5 text-xs font-bold text-coral-500 transition hover:bg-coral-400/10">🗑 Eliminar</button>}
                    </div>
                  </td>
                )}
              </tr>
            )})}
          </tbody>
        </table>
      </div>

      {modal && puedeGestionar && (
        <ModalCobro base={modal} soloPago={false} vehiculos={vehiculos} propietarios={propietarios} nombreProp={nombreProp} onClose={() => setModal(null)} onSave={guardar} />
      )}
      {modalPago && puedeRegistrarPago && (
        <ModalPago cobro={modalPago} empresa={empresa} nombreProp={nombreProp} onClose={() => setModalPago(null)} onSave={guardarAbono} />
      )}
      {modalPlazo && puedeGestionar && (
        <ModalPlazo cobro={modalPlazo} nombreProp={nombreProp} onClose={() => setModalPlazo(null)} onSave={guardarPlazo} />
      )}
      {modalSolicitar && (
        <ModalSolicitarPlazo cobro={modalSolicitar} nombreProp={nombreProp} onClose={() => setModalSolicitar(null)} onSave={enviarSolicitud} />
      )}
      {modalResolver && (
        <ModalResolverPlazo cobro={modalResolver} nombreProp={nombreProp} puedeResolver={puedeGestionar} onClose={() => setModalResolver(null)} onResolver={resolverSolicitud} />
      )}
    </div>
  )
}

// Registrar un pago / abono. Avisa si el monto supera el saldo y muestra cómo se repartirá.
function ModalPago({ cobro, empresa, nombreProp, onClose, onSave }) {
  const saldo = saldoCobro(cobro)
  const [monto, setMonto] = useState(String(saldo || cobro.monto || ''))
  const [fecha, setFecha] = useState(fechaLocalISO())
  const [metodo, setMetodo] = useState('Efectivo')
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  const [soporte, setSoporte] = useState('')          // dataUrl o URL del comprobante de pago
  const [subiendo, setSubiendo] = useState(false)
  const [escanear, setEscanear] = useState(false)
  const n = Math.round(Number(monto) || 0)
  const excede = n > saldo
  const puede = n > 0

  // Convierte un archivo (imagen o PDF) a dataUrl para subirlo luego.
  function archivoADataUrl(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(fr.result)
      fr.onerror = rej
      fr.readAsDataURL(file)
    })
  }
  async function elegirArchivo(e) {
    const file = e.target.files?.[0]; if (!file) return
    setSubiendo(true)
    try { setSoporte(await archivoADataUrl(file)) } catch {}
    setSubiendo(false)
  }

  async function enviar() {
    if (!puede || busy) return
    setBusy(true)
    let urlSoporte = ''
    // Si hay un soporte en dataUrl, lo sube a storage; si falla, lo guarda igual como dataUrl.
    if (soporte) {
      if (soporte.startsWith('data:')) {
        try { urlSoporte = await subirComprobantePago(soporte, empresa?.id) } catch { urlSoporte = soporte }
      } else urlSoporte = soporte
    }
    await onSave({ monto: n, fecha, metodo, nota, soporte: urlSoporte })
    setBusy(false)
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[88vh] w-full max-w-sm overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">Registrar pago</h2>
        <div className="mt-3 rounded-xl border border-cloud-line bg-cloud/50 p-3 text-sm">
          <p className="font-bold text-ink">{cobro.placa || '—'} · {nombreProp(cobro.propietario_id)}</p>
          <p className="text-ink-soft">{periodoLabel(cobro.periodo)} · administración <b className="text-ink">{money(cobro.monto)}</b></p>
          <p className="mt-0.5 text-ink-soft">Saldo de este mes: <b className="text-ink">{money(saldo)}</b>{(Number(cobro.abonado) || 0) > 0 ? ` · ya abonó ${money(cobro.abonado)}` : ''}</p>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          <div>
            <label className="label">Valor que paga</label>
            <InputPeso value={monto} onChange={setMonto} className="text-lg font-bold" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Fecha de pago</label><input type="date" className="input mt-1" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
            <div><label className="label">Método</label><select className="input mt-1" value={metodo} onChange={(e) => setMetodo(e.target.value)}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select></div>
          </div>
          <div><label className="label">Nota (opcional)</label><input className="input mt-1" value={nota} onChange={(e) => setNota(e.target.value)} /></div>

          {/* Soporte de pago: foto/PDF del comprobante (transferencia, consignación, etc.) */}
          <div>
            <label className="label">Soporte de pago (opcional)</label>
            {soporte ? (
              <div className="mt-1 flex items-center gap-2 rounded-xl border border-mint-500/40 bg-mint-500/10 px-3 py-2 text-sm font-semibold text-mint-700">
                <span className="truncate">✓ Comprobante adjunto</span>
                <button onClick={() => setSoporte('')} className="ml-auto rounded-lg px-2 py-1 text-xs font-bold text-coral-500 hover:bg-coral-400/10">Quitar</button>
              </div>
            ) : (
              <div className="mt-1 flex flex-wrap gap-2">
                <label className={`flex cursor-pointer items-center gap-1.5 rounded-lg border border-cloud-line px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-brand-50 hover:border-brand-300 ${subiendo ? 'opacity-60' : ''}`}>
                  📎 {subiendo ? 'Cargando…' : 'Adjuntar archivo'}
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={elegirArchivo} disabled={subiendo} />
                </label>
                <button type="button" onClick={() => setEscanear(true)} className="flex items-center gap-1.5 rounded-lg border border-cloud-line px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-brand-50 hover:border-brand-300">📷 Escanear</button>
              </div>
            )}
            <p className="mt-1 text-[11px] text-ink-faint">Puedes adjuntar la foto o el PDF del comprobante (transferencia, consignación, Nequi…).</p>
          </div>

          {excede && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
              ⚠️ El valor <b>{money(n)}</b> es mayor que el saldo del mes (<b>{money(saldo)}</b>). El excedente de <b>{money(n - saldo)}</b> se aplicará así, en orden: primero las <b>deudas de meses anteriores</b>, luego este mes y, por último, los <b>próximos meses</b> (quedan adelantados).
            </div>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={enviar} disabled={!puede || busy} className="btn-primary">{busy ? 'Registrando…' : 'Registrar pago'}</button>
        </div>
      </div>
      {escanear && <EscanearModal onReady={(pdf) => { setSoporte(pdf); setEscanear(false) }} onClose={() => setEscanear(false)} />}
    </div>
  )
}

// Dar un plazo (días o semanas más) con una anotación. Solo el administrativo.
function ModalPlazo({ cobro, nombreProp, onClose, onSave }) {
  const hoy = fechaLocalISO()
  const masDias = (dias) => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() + dias); return d.toISOString().slice(0, 10) }
  const [hasta, setHasta] = useState(cobro.plazo_hasta || masDias(7))
  const [nota, setNota] = useState(cobro.plazo_nota || '')
  const [busy, setBusy] = useState(false)
  async function enviar(quitar = false) { if (busy) return; setBusy(true); await onSave({ hasta: quitar ? '' : hasta, nota: quitar ? '' : nota }); setBusy(false) }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">⏳ Dar plazo de pago</h2>
        <div className="mt-3 rounded-xl border border-cloud-line bg-cloud/50 p-3 text-sm">
          <p className="font-bold text-ink">{cobro.placa || '—'} · {nombreProp(cobro.propietario_id)}</p>
          <p className="text-ink-soft">{periodoLabel(cobro.periodo)} · saldo <b className="text-ink">{money(saldoCobro(cobro))}</b></p>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {[{ t: '+1 semana', d: 7 }, { t: '+2 semanas', d: 14 }, { t: '+1 mes', d: 30 }].map((o) => (
              <button key={o.d} onClick={() => setHasta(masDias(o.d))} className="rounded-lg border border-cloud-line px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-brand-50 hover:border-brand-300">{o.t}</button>
            ))}
          </div>
          <div><label className="label">Dar plazo hasta</label><input type="date" min={hoy} className="input mt-1" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
          <div><label className="label">Anotación (por qué se da el plazo)</label><input className="input mt-1" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. acordado con el propietario" /></div>
          <p className="text-xs text-ink-faint">Mientras esté dentro del plazo no se marca como vencido. La anotación se quita sola cuando se complete el pago.</p>
        </div>
        <div className="mt-4 flex gap-2">
          {cobro.plazo_hasta && <button onClick={() => enviar(true)} disabled={busy} className="rounded-lg border border-coral-400/40 px-3 py-2 text-sm font-bold text-coral-500 transition hover:bg-coral-400/10">Quitar plazo</button>}
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={() => enviar(false)} disabled={busy || !hasta} className="btn-primary">{busy ? 'Guardando…' : 'Dar plazo'}</button>
        </div>
      </div>
    </div>
  )
}

// Contabilidad SOLICITA un plazo (no lo concede): queda pendiente para que el administrativo decida.
function ModalSolicitarPlazo({ cobro, nombreProp, onClose, onSave }) {
  const hoy = fechaLocalISO()
  const masDias = (dias) => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() + dias); return d.toISOString().slice(0, 10) }
  const [hasta, setHasta] = useState(masDias(7))
  const [nota, setNota] = useState('')
  const [busy, setBusy] = useState(false)
  async function enviar() { if (busy || !hasta || !nota.trim()) return; setBusy(true); await onSave({ hasta, nota: nota.trim() }); setBusy(false) }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">⏳ Solicitar plazo de pago</h2>
        <div className="mt-3 rounded-xl border border-cloud-line bg-cloud/50 p-3 text-sm">
          <p className="font-bold text-ink">{cobro.placa || '—'} · {nombreProp(cobro.propietario_id)}</p>
          <p className="text-ink-soft">{periodoLabel(cobro.periodo)} · saldo <b className="text-ink">{money(saldoCobro(cobro))}</b></p>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {[{ t: '+1 semana', d: 7 }, { t: '+2 semanas', d: 14 }, { t: '+1 mes', d: 30 }].map((o) => (
              <button key={o.d} onClick={() => setHasta(masDias(o.d))} className="rounded-lg border border-cloud-line px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-brand-50 hover:border-brand-300">{o.t}</button>
            ))}
          </div>
          <div><label className="label">Plazo solicitado hasta</label><input type="date" min={hoy} className="input mt-1" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
          <div><label className="label">Motivo de la solicitud</label><input className="input mt-1" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. el propietario pagará el viernes" /></div>
          <p className="text-xs text-ink-faint">La solicitud queda <b>pendiente</b>. El administrador la aprueba o la rechaza con una razón. Todo queda en el historial.</p>
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={enviar} disabled={busy || !hasta || !nota.trim()} className="btn-primary">{busy ? 'Enviando…' : 'Enviar solicitud'}</button>
        </div>
      </div>
    </div>
  )
}

// El administrativo revisa la solicitud pendiente (aprobar / rechazar con motivo) y ve el historial.
function ModalResolverPlazo({ cobro, nombreProp, puedeResolver, onClose, onResolver }) {
  const lista = solicitudesPlazo(cobro)
  const pend = solicitudPlazoPendiente(cobro)
  const [motivo, setMotivo] = useState('')
  const [rechazando, setRechazando] = useState(false)
  const [busy, setBusy] = useState(false)
  const fmt = (iso) => { try { return new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) } catch { return iso || '' } }
  async function aprobar() { if (busy || !pend) return; setBusy(true); await onResolver({ solicitudId: pend.id, aprobar: true, motivo: '' }); setBusy(false) }
  async function rechazar() { if (busy || !pend || !motivo.trim()) return; setBusy(true); await onResolver({ solicitudId: pend.id, aprobar: false, motivo: motivo.trim() }); setBusy(false) }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[88vh] w-full max-w-md overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">📩 Solicitudes de plazo</h2>
        <div className="mt-3 rounded-xl border border-cloud-line bg-cloud/50 p-3 text-sm">
          <p className="font-bold text-ink">{cobro.placa || '—'} · {nombreProp(cobro.propietario_id)}</p>
          <p className="text-ink-soft">{periodoLabel(cobro.periodo)} · saldo <b className="text-ink">{money(saldoCobro(cobro))}</b></p>
        </div>

        {/* Solicitud pendiente: el administrativo decide */}
        {pend && puedeResolver && (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
            <p className="text-sm font-bold text-amber-800">Solicitud pendiente</p>
            <p className="mt-1 text-sm text-ink">Pide plazo hasta <b>{pend.hasta || '—'}</b></p>
            {pend.nota && <p className="text-sm text-ink-soft">Motivo: {pend.nota}</p>}
            <p className="text-xs text-ink-faint">{pend.por ? `Solicitó: ${pend.por} · ` : ''}{fmt(pend.fecha)}</p>
            {rechazando ? (
              <div className="mt-3 flex flex-col gap-2">
                <label className="label">Razón del rechazo</label>
                <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Escribe por qué no se aprueba" autoFocus />
                <div className="flex gap-2">
                  <button onClick={() => setRechazando(false)} className="btn-ghost">Cancelar</button>
                  <button onClick={rechazar} disabled={busy || !motivo.trim()} className="ml-auto rounded-lg bg-coral-500 px-3 py-2 text-sm font-bold text-white transition hover:bg-coral-600 disabled:opacity-50">{busy ? 'Guardando…' : 'Confirmar rechazo'}</button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex gap-2">
                <button onClick={() => setRechazando(true)} disabled={busy} className="rounded-lg border border-coral-400/40 px-3 py-2 text-sm font-bold text-coral-500 transition hover:bg-coral-400/10">❌ Rechazar</button>
                <button onClick={aprobar} disabled={busy} className="ml-auto rounded-lg bg-mint-500 px-3 py-2 text-sm font-bold text-white transition hover:bg-mint-600 disabled:opacity-50">{busy ? 'Aprobando…' : '✓ Aprobar plazo'}</button>
              </div>
            )}
          </div>
        )}
        {pend && !puedeResolver && (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
            📩 Tu solicitud de plazo hasta <b>{pend.hasta || '—'}</b> está <b>pendiente</b> de que el administrador la apruebe.
          </div>
        )}

        {/* Historial completo */}
        <p className="mt-4 mb-2 text-xs font-bold uppercase tracking-wide text-ink-faint">Historial</p>
        <div className="flex flex-col gap-2">
          {lista.length === 0 && <p className="text-sm text-ink-faint">Aún no hay solicitudes.</p>}
          {[...lista].reverse().map((s) => {
            const color = s.estado === 'aprobada' ? 'border-mint-500/40 bg-mint-500/10' : s.estado === 'rechazada' ? 'border-coral-400/40 bg-coral-400/10' : 'border-amber-300 bg-amber-50'
            const tag = s.estado === 'aprobada' ? '✓ Aprobada' : s.estado === 'rechazada' ? '❌ Rechazada' : '📩 Pendiente'
            return (
              <div key={s.id} className={`rounded-xl border ${color} p-3 text-sm`}>
                <div className="flex items-center justify-between gap-2">
                  <b className="text-ink">{tag}</b>
                  <span className="text-xs text-ink-faint">{fmt(s.fecha)}</span>
                </div>
                <p className="mt-0.5 text-ink-soft">Plazo pedido hasta <b className="text-ink">{s.hasta || '—'}</b>{s.por ? ` · por ${s.por}` : ''}</p>
                {s.nota && <p className="text-ink-soft">Motivo: {s.nota}</p>}
                {s.estado === 'rechazada' && s.motivo_rechazo && <p className="font-semibold text-coral-600">Razón del rechazo: {s.motivo_rechazo}</p>}
                {(s.estado === 'aprobada' || s.estado === 'rechazada') && (s.resuelto_por || s.resuelto_fecha) && (
                  <p className="text-xs text-ink-faint">{s.resuelto_por ? `Resolvió: ${s.resuelto_por} · ` : ''}{fmt(s.resuelto_fecha)}</p>
                )}
              </div>
            )
          })}
        </div>

        <div className="mt-4 flex">
          <button onClick={onClose} className="btn-ghost ml-auto">Cerrar</button>
        </div>
      </div>
    </div>
  )
}

function ModalCobro({ base, soloPago = false, vehiculos, propietarios, nombreProp, onClose, onSave }) {
  const [f, setF] = useState({
    id: base.id, vehiculo_id: base.vehiculo_id || '', placa: base.placa || '',
    propietario_id: base.propietario_id || '', tenedor_id: base.tenedor_id || '',
    periodo: base.periodo || periodoActual(), concepto: base.concepto || 'Mensualidad',
    monto: base.monto || '', estado: soloPago ? 'pagado' : (base.estado || 'pendiente'),
    fecha_pago: base.fecha_pago || fechaLocalISO(), metodo: base.metodo || 'Efectivo', nota: base.nota || '',
  })
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }))
  function elegirVehiculo(id) {
    const v = vehiculos.find((x) => String(x.id) === String(id))
    setF((o) => ({ ...o, vehiculo_id: id, placa: v?.placa || '', propietario_id: v?.propietario_id || '', tenedor_id: v?.tenedor_id || '', monto: o.monto || v?.valor_cobro || '' }))
  }
  const mostrarPago = soloPago || f.estado === 'pagado'
  const puede = soloPago ? !!f.fecha_pago : (f.vehiculo_id && f.periodo && (Number(f.monto) >= 0))
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="card max-h-[88vh] w-full max-w-sm overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{soloPago ? 'Registrar pago' : base.id ? 'Editar cobro' : 'Nuevo cobro'}</h2>
        <div className="mt-3 flex flex-col gap-3">
          {soloPago ? (
            // Contabilidad: solo sube el pago. Los datos del cobro no se editan.
            <div className="rounded-xl border border-cloud-line bg-cloud/50 p-3 text-sm">
              <p className="font-bold text-ink">{f.placa || '—'} · {nombreProp(f.propietario_id)}</p>
              <p className="text-ink-soft">{periodoLabel(f.periodo)} · {f.concepto || 'Mensualidad'} · <b className="text-ink">{money(f.monto)}</b></p>
              <p className="mt-1 text-xs text-ink-faint">Si algún dato está mal, pídele el cambio al administrador.</p>
            </div>
          ) : (
            <>
              <div><label className="label">Vehículo</label>
                <select className="input mt-1" value={f.vehiculo_id} onChange={(e) => elegirVehiculo(e.target.value)}>
                  <option value="">Elige…</option>
                  {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.placa} · {nombreProp(v.propietario_id)}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Mes</label><input type="month" className="input mt-1" value={f.periodo} onChange={(e) => set('periodo', e.target.value)} /></div>
                <div><label className="label">Monto</label><InputPeso value={f.monto} onChange={(v) => set('monto', v)} /></div>
              </div>
              <div><label className="label">Concepto</label><input className="input mt-1" value={f.concepto} onChange={(e) => set('concepto', e.target.value)} /></div>
              <div><label className="label">Estado</label>
                <select className="input mt-1" value={f.estado} onChange={(e) => set('estado', e.target.value)}>
                  <option value="pendiente">Pendiente</option>
                  <option value="pagado">Pagado</option>
                </select>
              </div>
            </>
          )}
          {mostrarPago && (
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Fecha de pago</label><input type="date" className="input mt-1" value={f.fecha_pago} onChange={(e) => set('fecha_pago', e.target.value)} /></div>
              <div><label className="label">Método</label>
                <select className="input mt-1" value={f.metodo} onChange={(e) => set('metodo', e.target.value)}>{METODOS.map((m) => <option key={m}>{m}</option>)}</select>
              </div>
            </div>
          )}
          <div><label className="label">Nota (opcional)</label><input className="input mt-1" value={f.nota} onChange={(e) => set('nota', e.target.value)} /></div>
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost ml-auto">Cancelar</button>
          <button onClick={() => puede && onSave({ ...f, estado: soloPago ? 'pagado' : f.estado, fecha_pago: mostrarPago ? f.fecha_pago : null })} disabled={!puede} className="btn-primary">{soloPago ? 'Registrar pago' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}
