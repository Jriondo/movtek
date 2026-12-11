import { useEffect, useMemo, useState } from 'react'
import {
  listCobros, saveCobro, deleteCobro, generarCobrosMesManual, autoGenerarCobrosSiToca,
  listVehiculos, listPropietarios, nombrePropietario, saveEmpresa, saveVehiculo,
  periodoActual, periodoLabel, cobroVencido, fechaLocalISO, propietarioTieneVehiculo,
  getAdminAnual, setAdminAnual, listAdminAnual,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import { descargarComprobanteCobro } from '../lib/comprobante'
import BotonExcel from '../components/BotonExcel'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'

const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const METODOS = ['Efectivo', 'Transferencia', 'Nequi', 'Daviplata', 'Otro']

export default function Cobros() {
  const { empresa, recargarEmpresas } = useEmpresa() || {}
  const { esAdmin, rol, esPropietario, esContabilidad, propietarioId } = useAuth()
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
  const [modal, setModal] = useState(null)      // cobro a crear/editar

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
    const [vs, props] = await Promise.all([
      listVehiculos({ empresaId: empresa?.id }).catch(() => []),
      listPropietarios({ empresaId: empresa?.id }).catch(() => []),
    ])
    setVehiculos(vs)
    setPropietarios(props)
    // Por mes: un periodo exacto. Por año: todos los del año elegido.
    let cs = vista === 'anio'
      ? (await listCobros({ empresaId: empresa?.id, estado }).catch(() => [])).filter((c) => (c.periodo || '').startsWith(`${anio}-`))
      : await listCobros({ empresaId: empresa?.id, periodo, estado }).catch(() => [])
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
    const t = qPlaca.trim().toLowerCase()
    if (!t) return cobros
    return cobros.filter((c) => (c.placa || '').toLowerCase().includes(t) || nombreProp(c.propietario_id).toLowerCase().includes(t))
  }, [cobros, qPlaca, propietarios])

  const resumen = useMemo(() => {
    let pend = 0, pagado = 0, venc = 0
    for (const c of filtrados) {
      if ((c.estado || 'pendiente') === 'pagado') pagado += Number(c.monto) || 0
      else { pend += Number(c.monto) || 0; if (cobroVencido(c)) venc++ }
    }
    return { pend, pagado, venc }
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
    if (!filtrados.length) { alert('No hay cobros para exportar en este filtro.'); return }
    const cols = [
      { label: 'Mes', get: (c) => periodoLabel(c.periodo) },
      { label: 'Placa', get: (c) => c.placa || '' },
      { label: 'Propietario', get: (c) => nombreProp(c.propietario_id) },
      { label: 'Concepto', get: (c) => c.concepto || 'Mensualidad' },
      { label: 'Monto', get: (c) => Number(c.monto) || 0 },
      { label: 'Estado', get: (c) => (c.estado || 'pendiente') === 'pagado' ? 'Pagado' : (cobroVencido(c) ? 'Vencido' : 'Pendiente'),
        color: (c) => (c.estado || 'pendiente') === 'pagado' ? 'FF16A34A' : (cobroVencido(c) ? 'FFDC2626' : 'FFB45309') },
      { label: 'Fecha de pago', get: (c) => c.estado === 'pagado' ? (c.fecha_pago || '') : '' },
      { label: 'Método', get: (c) => c.estado === 'pagado' ? (c.metodo || '') : '' },
      { label: 'Nota', get: (c) => c.nota || '' },
    ]
    const titulo = vista === 'anio' ? `COBROS · Año ${anio}` : `COBROS · ${periodoLabel(periodo)}`
    descargarExcel(`Cobros_${vista === 'anio' ? anio : periodo}`, cols, filtrados, titulo, { empresa })
  }
  async function guardar(data) {
    await saveCobro({ ...data, empresa_id: empresa?.id }).catch((e) => alert('No se pudo guardar. ' + (e?.message || '')))
    // Al registrar un pago, emite el comprobante (factura) automáticamente.
    if ((data.estado || '') === 'pagado') {
      try { await descargarComprobanteCobro(empresa, data, nombreProp(data.propietario_id)) } catch {}
    }
    setModal(null); cargar()
  }

  // Badge de estado: todos con el MISMO formato (punto + texto), para que se vean parejos.
  const Punto = ({ color }) => <span className="h-2 w-2 flex-none rounded-full" style={{ background: color }} />
  const estadoBadge = (c) => {
    if ((c.estado || 'pendiente') === 'pagado')
      return <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-500/15 px-2.5 py-1 text-xs font-bold text-mint-600"><Punto color="#16a34a" />Pagado</span>
    if (cobroVencido(c))
      return <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-400/15 px-2.5 py-1 text-xs font-bold text-coral-500"><Punto color="#ef4444" />Vencido</span>
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700"><Punto color="#f59e0b" />Pendiente</span>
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
                  <input className="input mt-1 w-44" inputMode="numeric" value={adminValor}
                    onChange={(e) => setAdminValor(e.target.value.replace(/[^\d]/g, ''))} placeholder="Ej. 150000" />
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
          </select>
        </div>
        {vista === 'mes' ? (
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
        <div>
          <label className="label">Estado</label>
          <select className="input mt-1 w-auto" value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Todos</option>
            <option value="pendiente">Pendientes</option>
            <option value="pagado">Pagados</option>
          </select>
        </div>
        <div>
          <label className="label">Vehículo</label>
          <input className="input mt-1 w-auto" autoComplete="off" value={qPlaca} onChange={(e) => setQPlaca(e.target.value)} placeholder="Placa o propietario…" />
        </div>
        <div className="ml-auto flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-700">Pendiente: {money(resumen.pend)}</span>
          <span className="rounded-full bg-mint-500/15 px-2.5 py-1 text-mint-600">Pagado: {money(resumen.pagado)}</span>
          {resumen.venc > 0 && <span className="rounded-full bg-coral-400/15 px-2.5 py-1 text-coral-500">{resumen.venc} vencido(s)</span>}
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
            ) : filtrados.map((c) => (
              <tr key={c.id} className="border-t border-cloud-line">
                <td className="px-3 py-2.5 font-semibold">{c.placa || '—'}</td>
                <td className="px-3 py-2.5">{nombreProp(c.propietario_id)}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{periodoLabel(c.periodo)}</td>
                <td className="px-3 py-2.5">{c.concepto || 'Mensualidad'}</td>
                <td className="px-3 py-2.5 tabular-nums font-semibold">{money(c.monto)}</td>
                <td className="px-3 py-2.5">{estadoBadge(c)}</td>
                <td className="px-3 py-2.5 text-ink-soft">{c.estado === 'pagado'
                  ? <span className="inline-flex flex-wrap items-center gap-2">{`${c.fecha_pago || ''}${c.metodo ? ` · ${c.metodo}` : ''}`}<button onClick={() => descargarComprobanteCobro(empresa, c, nombreProp(c.propietario_id))} title="Descargar / imprimir comprobante" className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-xs font-bold text-brand-600 hover:bg-brand-100">🧾 Imprimir</button></span>
                  : '—'}</td>
                {puedeRegistrarPago && (
                  <td className="px-3 py-2.5">
                    <div className="ml-auto flex w-[138px] flex-col gap-1.5">
                      {(c.estado || 'pendiente') !== 'pagado' && (
                        <button onClick={() => setModal({ ...c, _soloPago: !puedeGestionar })} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-mint-500/40 px-2 py-1.5 text-xs font-bold text-mint-600 transition hover:bg-mint-500/10">✓ Registrar pago</button>
                      )}
                      {puedeGestionar && <button onClick={() => setModal(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cloud-line px-2 py-1.5 text-xs font-bold text-brand-600 transition hover:bg-brand-50 hover:border-brand-300">✎ Editar</button>}
                      {puedeGestionar && <button onClick={() => borrar(c)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-coral-400/40 px-2 py-1.5 text-xs font-bold text-coral-500 transition hover:bg-coral-400/10">🗑 Eliminar</button>}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && puedeRegistrarPago && (
        <ModalCobro base={modal} soloPago={!!modal._soloPago} vehiculos={vehiculos} propietarios={propietarios} nombreProp={nombreProp} onClose={() => setModal(null)} onSave={guardar} />
      )}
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
                <div><label className="label">Monto</label><input inputMode="numeric" className="input mt-1" value={f.monto} onChange={(e) => set('monto', e.target.value.replace(/[^\d]/g, ''))} /></div>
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
