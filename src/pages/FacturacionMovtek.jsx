import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import {
  listEmpresas, listPagosPlataforma, marcarPagoPlataforma,
  quitarPagoPlataforma, setPlataformaEmpresa, deleteEmpresa,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import BotonExcel from '../components/BotonExcel'

// --- Ayudas de dinero y fechas ---
const money = (n) => (n === null || n === undefined || n === '') ? '—' : '$' + (Number(n) || 0).toLocaleString('es-CO')
const soloDigitos = (v) => String(v || '').replace(/\D/g, '')
const miles = (v) => { const n = soloDigitos(v); return n ? Number(n).toLocaleString('es-CO') : '' }
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

function hoyISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
function mesActual() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
function etiquetaPeriodo(p) { const [y, m] = String(p).split('-'); return `${MESES[Number(m) - 1] || '?'} ${y}` }
function fechaBonita(iso) {
  if (!iso) return ''
  const m = String(iso).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}
function fechaBonitaDate(d) { return d ? fechaBonita(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`) : '' }
function parseFecha(s) {
  if (!s) return null
  const m = String(s).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}
// Suma n meses respetando el último día del mes (ej. 31 → 28/30).
function addMeses(fecha, n) {
  const base = new Date(fecha.getFullYear(), fecha.getMonth() + n, 1)
  const diasMes = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  base.setDate(Math.min(fecha.getDate(), diasMes))
  return base
}
function periodoDe(fecha) { return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}` }
// Fecha de vencimiento de un mes dado (usa el día en que se creó la empresa).
function venceDePeriodo(periodo, inicio) {
  const [y, m] = String(periodo).split('-').map(Number)
  const dia = inicio ? inicio.getDate() : 1
  const dm = new Date(y, m, 0).getDate()
  return new Date(y, m - 1, Math.min(dia, dm))
}
// Genera los meses que ya se deben cobrar (desde "inicio + 1 mes" hasta hoy).
function cobrosHasta(inicio, hoy) {
  const out = []
  if (!inicio) return out
  let f = addMeses(inicio, 1)
  let guard = 0
  while (f <= hoy && guard < 1200) { out.push({ periodo: periodoDe(f), vence: f }); f = addMeses(f, 1); guard++ }
  return out
}

export default function FacturacionMovtek() {
  const { esAdmin } = useAuth()
  const { recargarEmpresas } = useEmpresa()
  const [empresas, setEmpresas] = useState([])
  const [pagos, setPagos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [q, setQ] = useState('')
  const [soloPend, setSoloPend] = useState(false)
  const [msg, setMsg] = useState('')
  const [ayuda, setAyuda] = useState(false)
  const [seleccionada, setSeleccionada] = useState(null) // id de la empresa abierta (o null = cuadrícula)

  // Edición del valor mensual por empresa (borradores locales).
  const [valorDraft, setValorDraft] = useState({})
  const [desdeDraft, setDesdeDraft] = useState({})
  const [guardandoVal, setGuardandoVal] = useState('')

  // Formulario de cobro (marcar pagado o agregar uno nuevo).
  const [modal, setModal] = useState(null) // { empresaId, empresaNombre, periodo, monto, pagado, fecha, nota, nuevo }
  const [busyPago, setBusyPago] = useState(false)

  async function cargar() {
    setCargando(true)
    try {
      const [emp, pg] = await Promise.all([listEmpresas().catch(() => []), listPagosPlataforma().catch(() => [])])
      const transporte = (emp || []).filter((e) => !(e.es_maestra || e.id === 'movtek' || (e.nombre || '').toLowerCase() === 'movtek'))
      setEmpresas(transporte)
      setPagos(pg || [])
      const vd = {}, dd = {}
      transporte.forEach((e) => { vd[e.id] = e.plataforma_valor != null ? miles(e.plataforma_valor) : ''; dd[e.id] = e.plataforma_desde || '' })
      setValorDraft(vd); setDesdeDraft(dd)
    } finally { setCargando(false) }
  }
  useEffect(() => { if (esAdmin) cargar() }, [esAdmin])

  const hoy = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59) }, [])
  const pagoMap = useMemo(() => { const m = new Map(); pagos.forEach((p) => m.set(`${p.empresa_id}|${p.periodo}`, p)); return m }, [pagos])

  // Deriva, por empresa, su lista de cobros (pagados / pendientes) + totales.
  const datos = useMemo(() => {
    const term = q.trim().toLowerCase()
    return empresas
      .filter((e) => !term || (e.nombre || '').toLowerCase().includes(term) || (e.nit || '').includes(term))
      .map((e) => {
        const activa = e.plataforma_activa !== false
        const inicio = parseFecha(e.plataforma_desde) || parseFecha(e.created_at)
        const valor = e.plataforma_valor
        const esperados = activa ? cobrosHasta(inicio, hoy) : []
        // Une los meses automáticos con los que estén guardados (agregados a mano).
        const mapP = new Map()
        esperados.forEach(({ periodo, vence }) => mapP.set(periodo, { periodo, vence }))
        pagos.filter((p) => String(p.empresa_id) === String(e.id)).forEach((p) => {
          if (!mapP.has(p.periodo)) mapP.set(p.periodo, { periodo: p.periodo, vence: venceDePeriodo(p.periodo, inicio) })
        })
        const cobros = [...mapP.values()].map(({ periodo, vence }) => {
          const pg = pagoMap.get(`${e.id}|${periodo}`)
          return {
            periodo, vence,
            pagado: pg?.estado === 'pagado',
            guardado: !!pg,
            monto: pg?.monto != null ? pg.monto : valor,
            fecha_pago: pg?.fecha_pago || '',
            nota: pg?.nota || '',
          }
        }).sort((a, b) => (a.periodo < b.periodo ? 1 : -1))
        const ult = esperados.length ? esperados[esperados.length - 1].vence : (inicio || null)
        const proximo = activa && inicio ? addMeses(ult || inicio, 1) : null
        const pendientes = cobros.filter((c) => !c.pagado)
        const pendienteMonto = pendientes.reduce((s, c) => s + (Number(c.monto) || 0), 0)
        const pagadoMonto = cobros.filter((c) => c.pagado).reduce((s, c) => s + (Number(c.monto) || 0), 0)
        return { empresa: e, activa, inicio, valor, cobros, pendientes, pendienteMonto, pagadoMonto, proximo, sinInicio: !inicio }
      })
  }, [empresas, pagos, pagoMap, q, hoy])

  const totales = useMemo(() => {
    let pend = 0, pendMonto = 0, pagMonto = 0, sinValor = 0
    datos.forEach((d) => { pend += d.pendientes.length; pendMonto += d.pendienteMonto; pagMonto += d.pagadoMonto; if (d.activa && d.valor == null) sinValor++ })
    return { empresas: datos.length, pend, pendMonto, pagMonto, sinValor }
  }, [datos])

  const visibles = soloPend ? datos.filter((d) => d.pendientes.length > 0) : datos
  // Empresa abierta (se busca en 'datos' para que funcione aunque el filtro la oculte).
  const sel = seleccionada ? datos.find((d) => String(d.empresa.id) === String(seleccionada)) : null

  // Descarga a Excel el estado de cuentas (quién pagó y quién debe) según lo que se ve.
  async function descargarExcelFact() {
    const filas = []
    visibles.forEach((d) => d.cobros.forEach((c) => filas.push({
      empresa: d.empresa.nombre, nit: d.empresa.nit || '',
      mes: etiquetaPeriodo(c.periodo), vence: fechaBonitaDate(c.vence),
      valor: c.monto != null ? Number(c.monto) : '',
      estado: c.pagado ? 'Pagado' : 'Pendiente',
      fecha_pago: c.pagado ? fechaBonita(c.fecha_pago) : '',
      nota: c.nota || '',
    })))
    if (!filas.length) { alert('No hay cobros para descargar con el filtro actual.'); return }
    const columnas = [
      { label: 'Empresa', key: 'empresa' },
      { label: 'NIT', key: 'nit' },
      { label: 'Mes', key: 'mes' },
      { label: 'Se debe el', key: 'vence' },
      { label: 'Valor', key: 'valor' },
      { label: 'Estado', key: 'estado', color: (f) => (f.estado === 'Pagado' ? 'FF15803D' : 'FFB45309') },
      { label: 'Fecha de pago', key: 'fecha_pago' },
      { label: 'Nota', key: 'nota' },
    ]
    await descargarExcel('facturacion-movtek', columnas, filas, 'Facturación Movtek · Estado de cuentas')
  }

  async function guardarValor(empresaId) {
    setGuardandoVal(empresaId); setMsg('')
    try {
      await setPlataformaEmpresa(empresaId, { valor: soloDigitos(valorDraft[empresaId]) || '', desde: desdeDraft[empresaId] || '' })
      setEmpresas((arr) => arr.map((e) => e.id === empresaId
        ? { ...e, plataforma_valor: soloDigitos(valorDraft[empresaId]) ? Number(soloDigitos(valorDraft[empresaId])) : null, plataforma_desde: desdeDraft[empresaId] || null }
        : e))
      setMsg('✅ Valor mensual guardado.')
    } catch (err) { setMsg('No se pudo guardar el valor. ' + (err?.message || '')) }
    finally { setGuardandoVal('') }
  }

  // Abrir el formulario para marcar un mes como pagado.
  function abrirPagar(d, cobro) {
    setModal({ empresaId: d.empresa.id, empresaNombre: d.empresa.nombre, periodo: cobro.periodo, monto: cobro.monto != null ? miles(cobro.monto) : '', pagado: true, fecha: hoyISO(), nota: cobro.nota || '', nuevo: false })
  }
  // Abrir el formulario para AGREGAR un cobro a mano.
  function abrirAgregar(d) {
    setModal({ empresaId: d.empresa.id, empresaNombre: d.empresa.nombre, periodo: mesActual(), monto: d.valor != null ? miles(d.valor) : '', pagado: false, fecha: hoyISO(), nota: '', nuevo: true })
  }

  async function confirmarModal() {
    if (!modal || !modal.periodo) { setMsg('Elige el mes del cobro.'); return }
    setBusyPago(true); setMsg('')
    try {
      await marcarPagoPlataforma({
        empresaId: modal.empresaId, periodo: modal.periodo,
        monto: soloDigitos(modal.monto) || null,
        estado: modal.pagado ? 'pagado' : 'pendiente',
        fecha_pago: modal.pagado ? (modal.fecha || null) : null,
        nota: modal.nota || '',
      })
      await cargar(); setModal(null)
      setMsg(modal.pagado ? '✅ Pago registrado.' : '✅ Cobro agregado.')
    } catch (err) { setMsg('No se pudo guardar. ' + (err?.message || '')) }
    finally { setBusyPago(false) }
  }

  async function borrarCobro(empresaId, cobro) {
    const txt = cobro.pagado ? `¿Borrar el PAGO de ${etiquetaPeriodo(cobro.periodo)}? El mes volverá a quedar pendiente.`
      : `¿Borrar el cobro de ${etiquetaPeriodo(cobro.periodo)}?`
    if (!window.confirm(txt)) return
    setMsg('')
    try { await quitarPagoPlataforma({ empresaId, periodo: cobro.periodo }); await cargar(); setMsg('Registro borrado.') }
    catch (err) { setMsg('No se pudo borrar. ' + (err?.message || '')) }
  }

  async function eliminarEmpresa(e) {
    if (!window.confirm(`⚠️ ¿ELIMINAR la empresa "${e.nombre}"?\n\nSe borra la empresa y TODOS sus datos (vehículos, conductores, FUEC, cobros…). Esta acción NO se puede deshacer.`)) return
    if (!window.confirm(`Confirma otra vez: se eliminará "${e.nombre}" de forma permanente.`)) return
    setMsg('')
    try { await deleteEmpresa(e.id); setSeleccionada(null); await cargar(); recargarEmpresas?.(); setMsg(`Empresa "${e.nombre}" eliminada.`) }
    catch (err) { setMsg('No se pudo eliminar. ' + (err?.message || '')) }
  }

  if (!esAdmin) {
    return <div className="card p-8 text-center"><p className="text-sm font-semibold text-ink">Acceso restringido</p><p className="mt-1 text-sm text-ink-soft">Solo la administradora de Movtek puede ver la facturación de la plataforma.</p></div>
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Facturación Movtek</h1>
        <p className="mt-1 text-sm text-ink-soft">Aquí controlas <b>lo que cada empresa te paga a ti</b> por usar la plataforma. Solo tú ves esta pantalla.</p>
        <button className="mt-2 text-xs font-bold text-brand-600 hover:underline" onClick={() => setAyuda((v) => !v)}>
          {ayuda ? '▼ Ocultar: ¿cómo funciona?' : '▸ ¿Cómo funciona este módulo?'}
        </button>
        {ayuda && (
          <div className="mt-2 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-ink">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li><b>Pon el valor mensual</b> de cada empresa (cuánto te paga al mes) y dale <b>Guardar valor</b>.</li>
              <li>El sistema crea <b>un cobro cada mes</b>, empezando <b>un mes después</b> de que creaste la empresa.</li>
              <li>Cuando una empresa te pague, dale <b>Marcar pagado</b> y pon la fecha y una nota.</li>
              <li>Puedes <b>agregar un cobro a mano</b> (ej. un mes especial) o <b>borrar</b> cobros y pagos.</li>
              <li>Arriba ves el resumen: cuántos meses te deben y cuánto suman.</li>
            </ol>
          </div>
        )}
      </div>

      {/* Resumen */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta titulo="Empresas" valor={totales.empresas} sub="con facturación" />
        <Tarjeta titulo="Meses sin pagar" valor={totales.pend} sub="pendientes en total" tono={totales.pend ? 'alerta' : 'ok'} />
        <Tarjeta titulo="Te deben" valor={money(totales.pendMonto)} sub="suma de lo pendiente" tono={totales.pendMonto ? 'alerta' : 'ok'} />
        <Tarjeta titulo="Ya cobrado" valor={money(totales.pagMonto)} sub="pagos registrados" tono="ok" />
      </div>

      {totales.sinValor > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ⚠️ Hay <b>{totales.sinValor}</b> empresa(s) sin valor mensual. Escríbeles el valor y dale <b>Guardar valor</b> para poder calcular los cobros.
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Buscar empresa o NIT…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" checked={soloPend} onChange={(e) => setSoloPend(e.target.checked)} className="h-4 w-4 accent-brand-600" />
          Ver solo las que me deben
        </label>
        <button className="btn-ghost text-sm" onClick={cargar}>🔄 Actualizar</button>
        <BotonExcel onClick={descargarExcelFact}>Descargar a Excel</BotonExcel>
      </div>

      {msg && <p className="rounded-xl bg-brand-50 px-4 py-2.5 text-sm font-medium text-brand-600">{msg}</p>}

      {cargando && <p className="text-sm text-ink-soft">Cargando…</p>}
      {!cargando && !sel && !visibles.length && <p className="text-sm text-ink-soft">No hay empresas que mostrar.</p>}

      {/* Cuadrícula de empresas (cada una con su logo). Al entrar se ve su facturación. */}
      {!cargando && !sel && visibles.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibles.map((d) => {
            const e = d.empresa
            const color = e.color_primario || '#1d4ed8'
            return (
              <button key={e.id} onClick={() => setSeleccionada(e.id)} className="group flex flex-col overflow-hidden rounded-2xl border border-cloud-line bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="h-1.5 w-full" style={{ backgroundColor: color }} />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    {e.logo_url
                      ? <img src={e.logo_url} alt="" className="h-12 w-12 flex-none rounded-lg border border-cloud-line bg-white object-contain p-0.5" />
                      : <span className="grid h-12 w-12 flex-none place-items-center rounded-lg text-base font-extrabold text-white" style={{ backgroundColor: color }}>{(e.nombre || '?')[0]?.toUpperCase()}</span>}
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-extrabold leading-snug text-ink">{e.nombre}</p>
                      {e.nit && <p className="text-xs text-ink-soft">NIT {e.nit}</p>}
                    </div>
                  </div>
                  <div className="mt-auto">
                    {d.valor == null
                      ? <span className="inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Falta el valor</span>
                      : d.pendientes.length
                        ? <span className="inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">{d.pendientes.length} sin pagar · {money(d.pendienteMonto)}</span>
                        : <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">Al día ✓</span>}
                  </div>
                  <span className="text-xs font-bold text-brand-600 group-hover:underline">Ver facturación →</span>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* Detalle de la empresa seleccionada */}
      {sel && (() => { const d = sel; return (
        <div className="flex flex-col gap-3">
          <button className="btn-ghost w-max text-sm" onClick={() => setSeleccionada(null)}>← Volver a las empresas</button>
          <div key={d.empresa.id} className="card p-5">
            {/* Cabecera */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-extrabold text-ink">{d.empresa.nombre}</h2>
                <p className="text-xs text-ink-soft">
                  {d.empresa.nit ? `NIT ${d.empresa.nit} · ` : ''}
                  Creada: {fechaBonita(d.empresa.created_at) || '—'}
                  {d.proximo && <> · Próximo cobro: <b>{fechaBonitaDate(d.proximo)}</b></>}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {d.valor == null
                  ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Falta el valor</span>
                  : d.pendientes.length
                    ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{d.pendientes.length} sin pagar · {money(d.pendienteMonto)}</span>
                    : <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">Al día ✓</span>}
                <button className="rounded-lg px-2.5 py-1 text-xs font-bold text-coral-500 hover:bg-coral-50" title="Eliminar empresa" onClick={() => eliminarEmpresa(d.empresa)}>🗑️ Eliminar empresa</button>
              </div>
            </div>

            {/* Valor mensual */}
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-cloud px-3 py-3">
              <div>
                <span className="label">💵 ¿Cuánto te paga al mes?</span>
                <div className="flex items-center">
                  <span className="mr-1 text-ink-soft">$</span>
                  <input className="input w-36" inputMode="numeric" value={valorDraft[d.empresa.id] ?? ''} placeholder="0"
                    onChange={(e) => setValorDraft((v) => ({ ...v, [d.empresa.id]: miles(e.target.value) }))} />
                </div>
              </div>
              <div>
                <span className="label">📅 Cobrar desde (opcional)</span>
                <input type="date" className="input w-44" value={desdeDraft[d.empresa.id] || ''}
                  onChange={(e) => setDesdeDraft((v) => ({ ...v, [d.empresa.id]: e.target.value }))} />
              </div>
              <button className="btn-primary !py-2 text-sm" onClick={() => guardarValor(d.empresa.id)} disabled={guardandoVal === d.empresa.id}>
                {guardandoVal === d.empresa.id ? 'Guardando…' : '💾 Guardar valor'}
              </button>
              <button className="btn-ghost !py-2 text-sm" onClick={() => abrirAgregar(d)}>➕ Agregar cobro</button>
            </div>
            <p className="mt-1 text-xs text-ink-faint">“Cobrar desde” sirve si la empresa ya existía antes y quieres empezar a cobrarle desde otra fecha. Si lo dejas vacío, se usa la fecha en que la creaste.</p>

            {/* Lista de cobros */}
            {!d.cobros.length ? (
              <p className="mt-3 rounded-lg bg-cloud px-3 py-2 text-sm text-ink-soft">
                Todavía no hay cobros. El primero será {d.proximo ? <b>un mes después ({fechaBonitaDate(d.proximo)})</b> : 'un mes después de crear la empresa'}. Si quieres cobrar ya, usa <b>➕ Agregar cobro</b>.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-faint">
                      <th className="py-1.5 pr-3">Mes</th>
                      <th className="py-1.5 pr-3">Se debe el</th>
                      <th className="py-1.5 pr-3">Valor</th>
                      <th className="py-1.5 pr-3">Estado</th>
                      <th className="py-1.5 pr-3">Pago / nota</th>
                      <th className="py-1.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.cobros.map((c) => (
                      <tr key={c.periodo} className="border-t border-cloud-line align-top">
                        <td className="py-2 pr-3 font-semibold text-ink">{etiquetaPeriodo(c.periodo)}</td>
                        <td className="py-2 pr-3 tabular-nums text-ink-soft">{fechaBonitaDate(c.vence)}</td>
                        <td className="py-2 pr-3 tabular-nums">{money(c.monto)}</td>
                        <td className="py-2 pr-3">
                          {c.pagado
                            ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Pagado</span>
                            : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Pendiente</span>}
                        </td>
                        <td className="py-2 pr-3 text-xs text-ink-soft">
                          {c.pagado ? (<>{c.fecha_pago && <div>Pagó: {fechaBonita(c.fecha_pago)}</div>}{c.nota && <div className="text-ink">“{c.nota}”</div>}</>) : '—'}
                        </td>
                        <td className="py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {!c.pagado && <button className="btn-primary !px-3 !py-1 text-xs" onClick={() => abrirPagar(d, c)}>Marcar pagado</button>}
                            {c.guardado && <button className="rounded-lg px-2 py-1 text-xs font-bold text-coral-500 hover:bg-coral-50" title="Borrar este registro" onClick={() => borrarCobro(d.empresa.id, c)}>🗑️</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )})()}

      {/* Formulario de cobro (marcar pagado / agregar) */}
      {modal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => !busyPago && setModal(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-lg font-extrabold text-ink">{modal.nuevo ? 'Agregar cobro' : 'Registrar pago'}</h3>
            <p className="mt-0.5 text-sm text-ink-soft">{modal.empresaNombre}</p>
            <div className="mt-4 flex flex-col gap-3">
              <div>
                <span className="label">Mes del cobro</span>
                {modal.nuevo
                  ? <input type="month" className="input" value={modal.periodo} onChange={(e) => setModal((m) => ({ ...m, periodo: e.target.value }))} />
                  : <p className="font-semibold text-ink">{etiquetaPeriodo(modal.periodo)}</p>}
              </div>
              <div>
                <span className="label">Valor (COP)</span>
                <div className="flex items-center"><span className="mr-1 text-ink-soft">$</span>
                  <input className="input" inputMode="numeric" value={modal.monto} onChange={(e) => setModal((m) => ({ ...m, monto: miles(e.target.value) }))} />
                </div>
              </div>
              {modal.nuevo && (
                <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                  <input type="checkbox" checked={modal.pagado} onChange={(e) => setModal((m) => ({ ...m, pagado: e.target.checked }))} className="h-4 w-4 accent-brand-600" />
                  Esta empresa ya pagó este mes
                </label>
              )}
              {modal.pagado && (
                <>
                  <div>
                    <span className="label">Fecha del pago</span>
                    <input type="date" className="input" value={modal.fecha} onChange={(e) => setModal((m) => ({ ...m, fecha: e.target.value }))} />
                  </div>
                  <div>
                    <span className="label">Nota (opcional)</span>
                    <input className="input" placeholder="Ej: transferencia Bancolombia" value={modal.nota} onChange={(e) => setModal((m) => ({ ...m, nota: e.target.value }))} />
                  </div>
                </>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setModal(null)} disabled={busyPago}>Cancelar</button>
              <button className="btn-primary" onClick={confirmarModal} disabled={busyPago}>{busyPago ? 'Guardando…' : (modal.nuevo ? '➕ Guardar cobro' : '✅ Registrar pago')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Tarjeta({ titulo, valor, sub, tono }) {
  const color = tono === 'alerta' ? 'text-amber-700' : tono === 'ok' ? 'text-emerald-700' : 'text-ink'
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{titulo}</p>
      <p className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${color}`}>{valor}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-soft">{sub}</p>}
    </div>
  )
}
