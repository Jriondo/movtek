import { useEffect, useMemo, useState } from 'react'
import {
  listConductores, listVehiculos, listClientes, listMantPlan,
  nombreConductor, nombreMostrar, fechaLocalISO, propietarioTieneVehiculo,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import BotonExcel from '../components/BotonExcel'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'

const DOC_TARJETA = 'Tarjeta de operación'

// Días que faltan para la fecha (negativo = ya pasó). null = fecha inválida.
function diasPara(iso) {
  if (!iso) return null
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return null
  const f = new Date(y, m - 1, d); f.setHours(0, 0, 0, 0)
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  return Math.round((f - hoy) / 86400000)
}

// Estado del vencimiento. Depende del tipo de documento:
//  · Tarjeta de operación: avisa "Próximo" desde 2 meses (60 días) antes y pasa a
//    "Vence este mes" cuando faltan 15 días o menos.
//  · Otros documentos: "Está por vencer" cuando faltan 5 días o menos; "Vence este
//    mes" dentro del mes calendario; "Próximo" más adelante.
function estadoVenc(iso, doc) {
  const dias = diasPara(iso)
  if (dias == null) return null
  if (dias < 0) return 'vencido'
  if (doc === DOC_TARJETA) {
    if (dias <= 15) return 'vence_mes'       // faltan 15 días o menos
    if (dias <= 60) return 'por_vencer'      // alerta desde 2 meses antes
    return 'proximo'
  }
  if (dias <= 5) return 'por_vencer'
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  const [y, m, d] = String(iso).split('-').map(Number)
  const f = new Date(y, m - 1, d)
  const finMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 23, 59, 59)
  return f <= finMes ? 'vence_mes' : 'proximo'
}

// Etiqueta, colores y texto del contador de días por estado.
const ESTADO_INFO = {
  vencido:    { label: 'Vencido',         pill: 'bg-coral-400/15 text-coral-500', excel: 'FFDC2626' },
  por_vencer: { label: 'Está por vencer', pill: 'bg-orange-500/20 text-orange-700', excel: 'FFEA580C' },
  vence_mes:  { label: 'Vence este mes',  pill: 'bg-amber-400/20 text-amber-700', excel: 'FFB45309' },
  proximo:    { label: 'Próximo',         pill: 'bg-mint-500/15 text-mint-600', excel: 'FF16A34A' },
}
// Texto del contador: "faltan X días" / "vence hoy" / "venció hace X días".
function textoDias(dias) {
  if (dias == null) return ''
  if (dias < 0) return `venció hace ${-dias} día${-dias === 1 ? '' : 's'}`
  if (dias === 0) return 'vence hoy'
  return `falta${dias === 1 ? '' : 'n'} ${dias} día${dias === 1 ? '' : 's'}`
}
const fmtFecha = (iso) => iso ? String(iso).split('-').reverse().join('/') : '—'

const CATS = ['Conductores', 'Vehículos', 'Contratos maestros', 'Mantenimientos']
const FILTROS = [['todos', 'Todo'], ['vencido', 'Vencidos'], ['por_vencer', 'Por vencer'], ['vence_mes', 'Vence este mes'], ['proximo', 'Próximos']]
const PERIODOS = [['todos', 'Todas las fechas'], ['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']]

// [lunes, domingo] de la semana que contiene la fecha ISO.
function rangoSemana(iso) {
  const [y, m, d] = String(iso).split('-').map(Number)
  const base = new Date(y, m - 1, d)
  const off = (base.getDay() + 6) % 7
  const lun = new Date(base); lun.setDate(base.getDate() - off)
  const dom = new Date(lun); dom.setDate(lun.getDate() + 6)
  const f = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  return [f(lun), f(dom)]
}

export default function Reportes() {
  const { empresa } = useEmpresa() || {}
  const { esPropietario, propietarioId, esConductor, conductorId } = useAuth()
  const [cargando, setCargando] = useState(true)
  const [filas, setFilas] = useState([])
  const [filtro, setFiltro] = useState('todos')
  const [fCat, setFCat] = useState('todos')      // categoría (Vehículos, Conductores…)
  const [fDoc, setFDoc] = useState('todos')      // tipo de documento (SOAT, Tarjeta…)
  const [q, setQ] = useState('')
  const [periodo, setPeriodo] = useState('todos')
  const [fDia, setFDia] = useState(fechaLocalISO())
  const [fSem, setFSem] = useState(fechaLocalISO())
  const [fMes, setFMes] = useState(fechaLocalISO().slice(0, 7))
  const [fAnio, setFAnio] = useState(fechaLocalISO().slice(0, 4))

  useEffect(() => {
    let vivo = true
    async function cargar() {
      setCargando(true)
      let [conductores, vehiculos, clientes, mant] = await Promise.all([
        listConductores({ empresaId: empresa?.id }).catch(() => []),
        listVehiculos({ empresaId: empresa?.id }).catch(() => []),
        listClientes({ empresaId: empresa?.id }).catch(() => []),
        listMantPlan({ empresaId: empresa?.id }).catch(() => []),
      ])

      // Aislamiento por rol: el PROPIETARIO solo ve lo de SUS vehículos; el CONDUCTOR
      // solo el vehículo que maneja (y su propia licencia).
      if (esPropietario) {
        if (!propietarioId) { conductores = []; vehiculos = []; clientes = []; mant = [] }
        else {
          vehiculos = vehiculos.filter((v) => propietarioTieneVehiculo(v, propietarioId))
          const misPlacas = new Set(vehiculos.map((v) => String(v.placa || '').toUpperCase()))
          const misVehIds = new Set(vehiculos.map((v) => String(v.id)))
          const condIds = new Set()
          vehiculos.forEach((v) => (v.conductores_asignados || []).forEach((a) => condIds.add(String(a.id))))
          conductores = conductores.filter((c) => condIds.has(String(c.id)))
          clientes = clientes.filter((c) => c.vehiculos_scope !== 'seleccion'
            || (Array.isArray(c.vehiculos_ids) && c.vehiculos_ids.map(String).some((id) => misVehIds.has(id))))
          mant = mant.filter((m) => misPlacas.has(String(m.placa || '').toUpperCase()))
        }
      } else if (esConductor) {
        if (!conductorId) { conductores = []; vehiculos = []; clientes = []; mant = [] }
        else {
          vehiculos = vehiculos.filter((v) => (v.conductores_asignados || []).some((a) => String(a.id) === String(conductorId)))
          const misPlacas = new Set(vehiculos.map((v) => String(v.placa || '').toUpperCase()))
          conductores = conductores.filter((c) => String(c.id) === String(conductorId))
          clientes = []  // el conductor no ve contratos maestros
          mant = mant.filter((m) => misPlacas.has(String(m.placa || '').toUpperCase()))
        }
      }

      const out = []
      const add = (cat, item, cond, doc, fecha) => { const e = estadoVenc(fecha, doc); if (e) out.push({ cat, item, cond: cond || '', doc, fecha, estado: e, dias: diasPara(fecha) }) }

      conductores.filter((c) => c.estado_habilitacion !== 'inactivo').forEach((c) => {
        const n = nombreConductor(c)
        add('Conductores', n, n, 'Licencia', c.licencia_vencimiento)
        add('Conductores', n, n, 'Seguridad social', c.vigencia_seguridad)
      })
      vehiculos.filter((v) => v.estado !== 'inactivo').forEach((v) => {
        add('Vehículos', v.placa, '', 'SOAT', v.fecha_venc_soat)
        add('Vehículos', v.placa, '', 'Tecnomecánica', v.fecha_venc_tecnomecanica)
        add('Vehículos', v.placa, '', 'Tarjeta de operación', v.fecha_venc_toperacion)
        add('Vehículos', v.placa, '', 'RCC / RCE', v.fecha_venc_rcc_rce)
        add('Vehículos', v.placa, '', 'Rev. preventiva', v.fecha_venc_preventiva)
      })
      clientes.filter((c) => c.estado !== 'inactivo' && c.tiene_contrato === 'si').forEach((c) => {
        add('Contratos maestros', nombreMostrar(c), '', 'Contrato', c.contrato_fecha_fin)
      })
      mant.filter((m) => (m.estado_caso || 'abierto') !== 'cerrado').forEach((m) => {
        add('Mantenimientos', m.placa || '—', m.responsable || '', m.tipo || 'Mantenimiento', m.fecha_programada)
      })

      const orden = { vencido: 0, por_vencer: 1, vence_mes: 2, proximo: 3 }
      out.sort((a, b) => (orden[a.estado] - orden[b.estado]) || (a.fecha || '').localeCompare(b.fecha || ''))
      if (vivo) { setFilas(out); setCargando(false) }
    }
    cargar()
    return () => { vivo = false }
  }, [empresa?.id, esPropietario, propietarioId, esConductor, conductorId])

  // Tipos de documento presentes (para el desplegable), en orden alfabético.
  const tiposDoc = useMemo(() => [...new Set(filas.map((f) => f.doc).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })), [filas])

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase()
    return filas.filter((f) => {
      if (filtro !== 'todos' && f.estado !== filtro) return false
      if (fCat !== 'todos' && f.cat !== fCat) return false
      if (fDoc !== 'todos' && f.doc !== fDoc) return false
      if (t && !(`${f.item} ${f.cond} ${f.doc} ${f.cat}`.toLowerCase().includes(t))) return false
      if (periodo === 'dia' && f.fecha !== fDia) return false
      if (periodo === 'semana') { const [a, b] = rangoSemana(fSem); if (!(f.fecha >= a && f.fecha <= b)) return false }
      if (periodo === 'mes' && !(f.fecha || '').startsWith(fMes)) return false
      if (periodo === 'anio' && !(f.fecha || '').startsWith(`${fAnio}-`)) return false
      return true
    })
  }, [filas, filtro, fCat, fDoc, q, periodo, fDia, fSem, fMes, fAnio])

  const conteo = useMemo(() => {
    const c = { vencido: 0, por_vencer: 0, vence_mes: 0 }; const porCat = {}
    for (const f of filas) { if (c[f.estado] != null) c[f.estado]++; porCat[f.cat] = (porCat[f.cat] || 0) + 1 }
    return { ...c, porCat }
  }, [filas])

  function exportarExcel() {
    if (!visibles.length) { alert('No hay vencimientos para exportar.'); return }
    const cols = [
      { label: 'Categoría', get: (f) => f.cat },
      { label: 'Placa / Ítem', get: (f) => f.item },
      { label: 'Conductor / Responsable', get: (f) => f.cond },
      { label: 'Documento / Concepto', get: (f) => f.doc },
      { label: 'Fecha', get: (f) => f.fecha || '' },
      { label: 'Días restantes', get: (f) => f.dias == null ? '' : f.dias },
      { label: 'Estado', get: (f) => (ESTADO_INFO[f.estado] || {}).label || f.estado,
        color: (f) => (ESTADO_INFO[f.estado] || {}).excel || 'FF16A34A' },
    ]
    descargarExcel(`Reporte_vencimientos_${fechaLocalISO()}`, cols, visibles, `VENCIMIENTOS · ${empresa?.nombre || ''}`, { empresa })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ink">📊 Reportes</h1>
          <p className="mt-1 text-sm text-ink-soft">Vencimientos de conductores, vehículos, contratos y mantenimientos. Busca por placa o conductor y filtra por fecha.</p>
        </div>
        <BotonExcel onClick={exportarExcel}>Excel</BotonExcel>
      </div>

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-8">
        <div className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Reportes</p><p className="mt-1 font-display text-2xl font-extrabold text-ink">{filas.length}</p></div>
        <div className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Vencidos</p><p className="mt-1 font-display text-2xl font-extrabold text-coral-500">{conteo.vencido}</p></div>
        <div className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Por vencer</p><p className="mt-1 font-display text-2xl font-extrabold text-orange-600">{conteo.por_vencer}</p></div>
        <div className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Vence este mes</p><p className="mt-1 font-display text-2xl font-extrabold text-amber-600">{conteo.vence_mes}</p></div>
        {CATS.map((cat) => (
          <div key={cat} className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">{cat}</p><p className="mt-1 font-display text-2xl font-extrabold text-ink">{conteo.porCat[cat] || 0}</p></div>
        ))}
      </div>

      {/* Búsqueda + periodo */}
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <div className="min-w-[180px] flex-1">
          <label className="label">Buscar (placa o conductor)</label>
          <input className="input mt-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ej. ABC123 o Juan Pérez…" />
        </div>
        <div>
          <label className="label">Categoría</label>
          <select className="input mt-1 w-auto" value={fCat} onChange={(e) => setFCat(e.target.value)}>
            <option value="todos">Todas las categorías</option>
            {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Documento</label>
          <select className="input mt-1 w-auto" value={fDoc} onChange={(e) => setFDoc(e.target.value)}>
            <option value="todos">Todos los documentos</option>
            {tiposDoc.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Por fecha</label>
          <select className="input mt-1 w-auto" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            {PERIODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        {periodo === 'dia' && <div><label className="label">Día</label><input type="date" className="input mt-1 w-auto" value={fDia} onChange={(e) => setFDia(e.target.value)} /></div>}
        {periodo === 'semana' && <div><label className="label">Semana (elige un día)</label><input type="date" className="input mt-1 w-auto" value={fSem} onChange={(e) => setFSem(e.target.value)} /></div>}
        {periodo === 'mes' && <div><label className="label">Mes</label><input type="month" className="input mt-1 w-auto" value={fMes} onChange={(e) => setFMes(e.target.value)} /></div>}
        {periodo === 'anio' && <div><label className="label">Año</label><input type="number" min="2020" max="2100" className="input mt-1 w-24" value={fAnio} onChange={(e) => setFAnio(e.target.value)} /></div>}
      </div>

      {/* Filtro por estado */}
      <div className="flex flex-wrap gap-2">
        {FILTROS.map(([v, l]) => (
          <button key={v} onClick={() => setFiltro(v)} className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${filtro === v ? 'bg-brand-500 text-white shadow-glow' : 'bg-cloud text-ink-soft hover:text-ink'}`}>{l}</button>
        ))}
        <span className="ml-auto self-center text-sm text-ink-soft">{visibles.length} ítem(s)</span>
      </div>

      {cargando ? <p className="text-ink-faint">Cargando…</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-cloud text-left text-xs uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-4 py-2.5">Categoría</th>
                <th className="px-4 py-2.5">Placa / Ítem</th>
                <th className="px-4 py-2.5">Conductor / Responsable</th>
                <th className="px-4 py-2.5">Documento</th>
                <th className="px-4 py-2.5">Fecha</th>
                <th className="px-4 py-2.5">Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f, i) => (
                <tr key={i} className="border-t border-cloud-line">
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{f.cat}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{f.item}</td>
                  <td className="px-4 py-2.5 text-ink-soft">{f.cond || '—'}</td>
                  <td className="px-4 py-2.5">{f.doc}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                    {fmtFecha(f.fecha)}
                    <span className="block text-xs font-semibold text-ink-faint">{textoDias(f.dias)}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <span className={`pill ${(ESTADO_INFO[f.estado] || {}).pill || ''}`}>{(ESTADO_INFO[f.estado] || {}).label || f.estado}</span>
                  </td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-soft">No hay resultados con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
