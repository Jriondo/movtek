import { useEffect, useMemo, useState } from 'react'
import {
  listConductores, listVehiculos, listClientes, listMantPlan, listCobros,
  nombreConductor, nombreMostrar, cobroVencido, periodoLabel, fechaLocalISO,
} from '../lib/db'
import { descargarExcel } from '../lib/excel'
import BotonExcel from '../components/BotonExcel'
import { useEmpresa } from '../context/EmpresaContext'

// 'vencido' (ya pasó) o 'vence_mes' (vence de hoy a fin de mes). null = no aplica.
function estadoVenc(iso) {
  if (!iso) return null
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return null
  const f = new Date(y, m - 1, d)
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  if (f < hoy) return 'vencido'
  const fin = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 23, 59, 59)
  return f <= fin ? 'vence_mes' : null
}
const fmtFecha = (iso) => iso ? String(iso).split('-').reverse().join('/') : '—'

const CATS = ['Conductores', 'Vehículos', 'Contratos maestros', 'Mantenimientos', 'Cobros']
const FILTROS = [['todos', 'Todo'], ['vencido', 'Vencidos'], ['vence_mes', 'Vence este mes']]

export default function Reportes() {
  const { empresa } = useEmpresa() || {}
  const [cargando, setCargando] = useState(true)
  const [filas, setFilas] = useState([])
  const [filtro, setFiltro] = useState('todos')

  useEffect(() => {
    let vivo = true
    async function cargar() {
      setCargando(true)
      const [conductores, vehiculos, clientes, mant, cobros] = await Promise.all([
        listConductores({ empresaId: empresa?.id }).catch(() => []),
        listVehiculos({ empresaId: empresa?.id }).catch(() => []),
        listClientes({ empresaId: empresa?.id }).catch(() => []),
        listMantPlan({ empresaId: empresa?.id }).catch(() => []),
        listCobros({ empresaId: empresa?.id }).catch(() => []),
      ])
      const out = []
      const add = (cat, item, doc, fecha, estado) => { if (estado) out.push({ cat, item, doc, fecha, estado }) }

      conductores.filter((c) => c.estado_habilitacion !== 'inactivo').forEach((c) => {
        add('Conductores', nombreConductor(c), 'Licencia', c.licencia_vencimiento, estadoVenc(c.licencia_vencimiento))
        add('Conductores', nombreConductor(c), 'Seguridad social', c.vigencia_seguridad, estadoVenc(c.vigencia_seguridad))
      })
      vehiculos.filter((v) => v.estado !== 'inactivo').forEach((v) => {
        add('Vehículos', v.placa, 'SOAT', v.fecha_venc_soat, estadoVenc(v.fecha_venc_soat))
        add('Vehículos', v.placa, 'Tecnomecánica', v.fecha_venc_tecnomecanica, estadoVenc(v.fecha_venc_tecnomecanica))
        add('Vehículos', v.placa, 'Tarjeta de operación', v.fecha_venc_toperacion, estadoVenc(v.fecha_venc_toperacion))
        add('Vehículos', v.placa, 'RCC / RCE', v.fecha_venc_rcc_rce, estadoVenc(v.fecha_venc_rcc_rce))
        add('Vehículos', v.placa, 'Rev. preventiva', v.fecha_venc_preventiva, estadoVenc(v.fecha_venc_preventiva))
      })
      clientes.filter((c) => c.estado !== 'inactivo' && c.tiene_contrato === 'si').forEach((c) => {
        add('Contratos maestros', nombreMostrar(c), 'Contrato', c.contrato_fecha_fin, estadoVenc(c.contrato_fecha_fin))
      })
      mant.filter((m) => (m.estado_caso || 'abierto') !== 'cerrado').forEach((m) => {
        add('Mantenimientos', m.placa || '—', m.tipo || 'Mantenimiento', m.fecha_programada, estadoVenc(m.fecha_programada))
      })
      cobros.filter((c) => (c.estado || 'pendiente') !== 'pagado' && cobroVencido(c)).forEach((c) => {
        add('Cobros', c.placa || '—', `Cuota ${periodoLabel(c.periodo)}`, c.fecha_limite || `${c.periodo}-01`, 'vencido')
      })

      out.sort((a, b) => (a.estado === b.estado ? (a.fecha || '').localeCompare(b.fecha || '') : (a.estado === 'vencido' ? -1 : 1)))
      if (vivo) { setFilas(out); setCargando(false) }
    }
    cargar()
    return () => { vivo = false }
  }, [empresa?.id])

  const visibles = useMemo(() => filtro === 'todos' ? filas : filas.filter((f) => f.estado === filtro), [filas, filtro])
  const conteo = useMemo(() => {
    const c = { vencido: 0, vence_mes: 0 }; const porCat = {}
    for (const f of filas) { c[f.estado]++; porCat[f.cat] = (porCat[f.cat] || 0) + 1 }
    return { ...c, porCat }
  }, [filas])

  function exportarExcel() {
    if (!visibles.length) { alert('No hay vencimientos para exportar.'); return }
    const cols = [
      { label: 'Categoría', get: (f) => f.cat },
      { label: 'Ítem', get: (f) => f.item },
      { label: 'Documento / Concepto', get: (f) => f.doc },
      { label: 'Fecha', get: (f) => f.fecha || '' },
      { label: 'Estado', get: (f) => f.estado === 'vencido' ? 'Vencido' : 'Vence este mes',
        color: (f) => f.estado === 'vencido' ? 'FFDC2626' : 'FFB45309' },
    ]
    descargarExcel(`Reporte_vencimientos_${fechaLocalISO()}`, cols, visibles, `VENCIMIENTOS · ${empresa?.nombre || ''}`, { empresa })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-ink">📊 Reportes</h1>
          <p className="mt-1 text-sm text-ink-soft">Consolidado de lo que está <b>vencido</b> o <b>vence este mes</b>: conductores, vehículos, contratos, mantenimientos y cobros.</p>
        </div>
        <BotonExcel onClick={exportarExcel}>Excel</BotonExcel>
      </div>

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Vencidos</p><p className="mt-1 font-display text-2xl font-extrabold text-coral-500">{conteo.vencido}</p></div>
        <div className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">Vence este mes</p><p className="mt-1 font-display text-2xl font-extrabold text-amber-600">{conteo.vence_mes}</p></div>
        {CATS.map((cat) => (
          <div key={cat} className="card p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-faint">{cat}</p><p className="mt-1 font-display text-2xl font-extrabold text-ink">{conteo.porCat[cat] || 0}</p></div>
        ))}
      </div>

      {/* Filtro */}
      <div className="flex flex-wrap gap-2">
        {FILTROS.map(([v, l]) => (
          <button key={v} onClick={() => setFiltro(v)} className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${filtro === v ? 'bg-brand-500 text-white shadow-glow' : 'bg-cloud text-ink-soft hover:text-ink'}`}>{l}</button>
        ))}
        <span className="ml-auto self-center text-sm text-ink-soft">{visibles.length} ítem(s)</span>
      </div>

      {cargando ? <p className="text-ink-faint">Cargando…</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-cloud text-left text-xs uppercase tracking-wide text-ink-soft">
              <tr>
                <th className="px-4 py-2.5">Categoría</th>
                <th className="px-4 py-2.5">Ítem</th>
                <th className="px-4 py-2.5">Documento / Concepto</th>
                <th className="px-4 py-2.5">Fecha</th>
                <th className="px-4 py-2.5">Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f, i) => (
                <tr key={i} className="border-t border-cloud-line">
                  <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{f.cat}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink">{f.item}</td>
                  <td className="px-4 py-2.5">{f.doc}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{fmtFecha(f.fecha)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    {f.estado === 'vencido'
                      ? <span className="pill bg-coral-400/15 text-coral-500">🔴 Vencido</span>
                      : <span className="pill bg-amber-400/20 text-amber-700">🟠 Vence este mes</span>}
                  </td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-soft">✅ Nada vencido ni por vencer este mes.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
