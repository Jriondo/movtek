import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import {
  listEmpresas, listPagosPlataforma, marcarPagoPlataforma,
  quitarPagoPlataforma, setPlataformaEmpresa,
} from '../lib/db'

// --- Ayudas de dinero y fechas ---
const money = (n) => (n === null || n === undefined || n === '') ? '—' : '$' + (Number(n) || 0).toLocaleString('es-CO')
const soloDigitos = (v) => String(v || '').replace(/\D/g, '')
const miles = (v) => { const n = soloDigitos(v); return n ? Number(n).toLocaleString('es-CO') : '' }
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

function hoyISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
function etiquetaPeriodo(p) { const [y, m] = String(p).split('-'); return `${MESES[Number(m) - 1] || '?'} ${y}` }
function fechaBonita(iso) {
  if (!iso) return ''
  const m = String(iso).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return iso
  return `${m[3]}/${m[2]}/${m[1]}`
}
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

// Genera los meses que ya se deben cobrar (desde "inicio + 1 mes" hasta hoy).
function cobrosHasta(inicio, hoy) {
  const out = []
  if (!inicio) return out
  let f = addMeses(inicio, 1)
  let guard = 0
  while (f <= hoy && guard < 1200) {
    out.push({ periodo: periodoDe(f), vence: f })
    f = addMeses(f, 1)
    guard++
  }
  return out
}

export default function FacturacionMovtek() {
  const { esAdmin } = useAuth()
  const [empresas, setEmpresas] = useState([])
  const [pagos, setPagos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [q, setQ] = useState('')
  const [soloPend, setSoloPend] = useState(false)
  const [msg, setMsg] = useState('')

  // Edición del valor mensual por empresa (borradores locales).
  const [valorDraft, setValorDraft] = useState({})
  const [desdeDraft, setDesdeDraft] = useState({})
  const [guardandoVal, setGuardandoVal] = useState('')

  // Formulario para marcar un pago.
  const [cobrando, setCobrando] = useState(null) // { empresaId, periodo, fecha, nota, monto }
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

  // Mapa de pagos por empresa+periodo.
  const pagoMap = useMemo(() => {
    const m = new Map()
    pagos.forEach((p) => m.set(`${p.empresa_id}|${p.periodo}`, p))
    return m
  }, [pagos])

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
        const cobros = esperados.map(({ periodo, vence }) => {
          const pg = pagoMap.get(`${e.id}|${periodo}`)
          const pagado = pg?.estado === 'pagado'
          return {
            periodo, vence,
            pagado,
            monto: pg?.monto != null ? pg.monto : valor,
            fecha_pago: pg?.fecha_pago || '',
            nota: pg?.nota || '',
          }
        }).reverse() // más reciente primero
        const proximo = activa && inicio ? (() => {
          const ult = esperados.length ? esperados[esperados.length - 1].vence : null
          const next = ult ? addMeses(ult, 1) : addMeses(inicio, 1)
          return next
        })() : null
        const pendientes = cobros.filter((c) => !c.pagado)
        const pendienteMonto = pendientes.reduce((s, c) => s + (Number(c.monto) || 0), 0)
        const pagadoMonto = cobros.filter((c) => c.pagado).reduce((s, c) => s + (Number(c.monto) || 0), 0)
        return { empresa: e, activa, inicio, valor, cobros, pendientes, pendienteMonto, pagadoMonto, proximo, sinInicio: !inicio }
      })
  }, [empresas, pagoMap, q, hoy])

  const totales = useMemo(() => {
    let pend = 0, pendMonto = 0, pagMonto = 0, sinValor = 0
    datos.forEach((d) => {
      pend += d.pendientes.length
      pendMonto += d.pendienteMonto
      pagMonto += d.pagadoMonto
      if (d.activa && (d.valor == null)) sinValor++
    })
    return { empresas: datos.length, pend, pendMonto, pagMonto, sinValor }
  }, [datos])

  const visibles = soloPend ? datos.filter((d) => d.pendientes.length > 0) : datos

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

  function abrirCobro(empresaId, cobro) {
    setCobrando({ empresaId, periodo: cobro.periodo, fecha: hoyISO(), nota: '', monto: cobro.monto != null ? miles(cobro.monto) : '' })
  }

  async function confirmarCobro() {
    if (!cobrando) return
    setBusyPago(true); setMsg('')
    try {
      await marcarPagoPlataforma({
        empresaId: cobrando.empresaId, periodo: cobrando.periodo,
        monto: soloDigitos(cobrando.monto) || null, fecha_pago: cobrando.fecha || null,
        nota: cobrando.nota || '', estado: 'pagado',
      })
      await cargar()
      setCobrando(null)
      setMsg('✅ Pago registrado.')
    } catch (err) { setMsg('No se pudo registrar el pago. ' + (err?.message || '')) }
    finally { setBusyPago(false) }
  }

  async function deshacer(empresaId, periodo) {
    if (!window.confirm('¿Marcar este mes como PENDIENTE de nuevo? Se borrará el registro del pago.')) return
    setMsg('')
    try { await quitarPagoPlataforma({ empresaId, periodo }); await cargar(); setMsg('Se marcó como pendiente.') }
    catch (err) { setMsg('No se pudo deshacer. ' + (err?.message || '')) }
  }

  if (!esAdmin) {
    return <div className="card p-8 text-center"><p className="text-sm font-semibold text-ink">Acceso restringido</p><p className="mt-1 text-sm text-ink-soft">Solo la administradora de Movtek puede ver la facturación de la plataforma.</p></div>
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Facturación Movtek</h1>
        <p className="mt-1 text-sm text-ink-soft">Control de lo que te paga cada empresa por usar la plataforma. El cobro empieza <b>un mes después</b> de crear la empresa y se repite cada mes. Solo tú ves esta información.</p>
      </div>

      {/* Resumen */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta titulo="Empresas" valor={totales.empresas} sub="con facturación activa" />
        <Tarjeta titulo="Meses pendientes" valor={totales.pend} sub="sin pagar aún" tono={totales.pend ? 'alerta' : 'ok'} />
        <Tarjeta titulo="Por cobrar" valor={money(totales.pendMonto)} sub="suma de lo pendiente" tono={totales.pendMonto ? 'alerta' : 'ok'} />
        <Tarjeta titulo="Cobrado (histórico)" valor={money(totales.pagMonto)} sub="pagos registrados" tono="ok" />
      </div>

      {totales.sinValor > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          ⚠️ Hay <b>{totales.sinValor}</b> empresa(s) sin valor mensual definido. Escríbeles el valor para poder calcular los cobros.
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Buscar empresa o NIT…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" checked={soloPend} onChange={(e) => setSoloPend(e.target.checked)} className="h-4 w-4 accent-brand-600" />
          Solo con pendientes
        </label>
        <button className="btn-ghost text-sm" onClick={cargar}>🔄 Actualizar</button>
      </div>

      {msg && <p className="rounded-xl bg-brand-50 px-4 py-2.5 text-sm font-medium text-brand-600">{msg}</p>}

      {cargando && <p className="text-sm text-ink-soft">Cargando…</p>}
      {!cargando && !visibles.length && <p className="text-sm text-ink-soft">No hay empresas que mostrar.</p>}

      {/* Empresas */}
      <div className="flex flex-col gap-4">
        {visibles.map((d) => (
          <div key={d.empresa.id} className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-extrabold text-ink">{d.empresa.nombre}</h2>
                <p className="text-xs text-ink-soft">
                  {d.empresa.nit ? `NIT ${d.empresa.nit} · ` : ''}
                  Creada: {fechaBonita(d.empresa.created_at) || '—'}
                  {d.proximo && <> · Próximo cobro: <b>{fechaBonita(periodoDe(d.proximo) + '-' + String(d.proximo.getDate()).padStart(2, '0'))}</b></>}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {d.pendientes.length > 0
                  ? <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{d.pendientes.length} pendiente{d.pendientes.length > 1 ? 's' : ''} · {money(d.pendienteMonto)}</span>
                  : <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">Al día ✓</span>}
              </div>
            </div>

            {/* Valor mensual */}
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl bg-cloud px-3 py-3">
              <div>
                <span className="label">Valor mensual (COP)</span>
                <div className="flex items-center">
                  <span className="mr-1 text-ink-soft">$</span>
                  <input className="input w-36" inputMode="numeric" value={valorDraft[d.empresa.id] ?? ''} placeholder="0"
                    onChange={(e) => setValorDraft((v) => ({ ...v, [d.empresa.id]: miles(e.target.value) }))} />
                </div>
              </div>
              <div>
                <span className="label">Cobrar desde (opcional)</span>
                <input type="date" className="input w-44" value={desdeDraft[d.empresa.id] || ''}
                  onChange={(e) => setDesdeDraft((v) => ({ ...v, [d.empresa.id]: e.target.value }))} />
              </div>
              <button className="btn-primary !py-2 text-sm" onClick={() => guardarValor(d.empresa.id)} disabled={guardandoVal === d.empresa.id}>
                {guardandoVal === d.empresa.id ? 'Guardando…' : '💾 Guardar valor'}
              </button>
              {d.valor == null && <span className="text-xs text-amber-700">Escribe el valor para calcular los cobros.</span>}
            </div>

            {/* Lista de cobros */}
            {d.sinInicio ? (
              <p className="mt-3 text-sm text-ink-soft">No se pudo determinar la fecha de inicio de esta empresa. Usa “Cobrar desde” para fijarla.</p>
            ) : !d.cobros.length ? (
              <p className="mt-3 text-sm text-ink-soft">Aún no hay cobros: el primero será un mes después de la creación{d.proximo ? ` (${etiquetaPeriodo(periodoDe(d.proximo))})` : ''}.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-faint">
                      <th className="py-1.5 pr-3">Mes</th>
                      <th className="py-1.5 pr-3">Vence</th>
                      <th className="py-1.5 pr-3">Valor</th>
                      <th className="py-1.5 pr-3">Estado</th>
                      <th className="py-1.5 pr-3">Pago / nota</th>
                      <th className="py-1.5"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.cobros.map((c) => {
                      const abierto = cobrando && cobrando.empresaId === d.empresa.id && cobrando.periodo === c.periodo
                      return (
                        <tr key={c.periodo} className="border-t border-cloud-line align-top">
                          <td className="py-2 pr-3 font-semibold text-ink">{etiquetaPeriodo(c.periodo)}</td>
                          <td className="py-2 pr-3 tabular-nums text-ink-soft">{fechaBonita(periodoDe(c.vence) + '-' + String(c.vence.getDate()).padStart(2, '0'))}</td>
                          <td className="py-2 pr-3 tabular-nums">{money(c.monto)}</td>
                          <td className="py-2 pr-3">
                            {c.pagado
                              ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Pagado</span>
                              : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Pendiente</span>}
                          </td>
                          <td className="py-2 pr-3 text-xs text-ink-soft">
                            {c.pagado ? (
                              <>
                                {c.fecha_pago && <div>Pagó: {fechaBonita(c.fecha_pago)}</div>}
                                {c.nota && <div className="text-ink">“{c.nota}”</div>}
                              </>
                            ) : '—'}
                          </td>
                          <td className="py-2 text-right">
                            {c.pagado ? (
                              <button className="btn-ghost !px-2.5 !py-1 text-xs text-coral-500" onClick={() => deshacer(d.empresa.id, c.periodo)}>Deshacer</button>
                            ) : abierto ? null : (
                              <button className="btn-primary !px-3 !py-1 text-xs" onClick={() => abrirCobro(d.empresa.id, c)}>Marcar pagado</button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Mini-formulario para registrar un pago */}
      {cobrando && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => !busyPago && setCobrando(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-lg font-extrabold text-ink">Registrar pago</h3>
            <p className="mt-0.5 text-sm text-ink-soft">{etiquetaPeriodo(cobrando.periodo)}</p>
            <div className="mt-4 flex flex-col gap-3">
              <div>
                <span className="label">Valor pagado (COP)</span>
                <div className="flex items-center"><span className="mr-1 text-ink-soft">$</span>
                  <input className="input" inputMode="numeric" value={cobrando.monto} onChange={(e) => setCobrando((c) => ({ ...c, monto: miles(e.target.value) }))} />
                </div>
              </div>
              <div>
                <span className="label">Fecha del pago</span>
                <input type="date" className="input" value={cobrando.fecha} onChange={(e) => setCobrando((c) => ({ ...c, fecha: e.target.value }))} />
              </div>
              <div>
                <span className="label">Nota (opcional)</span>
                <input className="input" placeholder="Ej: transferencia Bancolombia" value={cobrando.nota} onChange={(e) => setCobrando((c) => ({ ...c, nota: e.target.value }))} />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setCobrando(null)} disabled={busyPago}>Cancelar</button>
              <button className="btn-primary" onClick={confirmarCobro} disabled={busyPago}>{busyPago ? 'Guardando…' : '✅ Registrar pago'}</button>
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
