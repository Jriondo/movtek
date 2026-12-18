import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listFuec, exportFuecCsv, itinerarioTexto, ocasionalTexto, getFuec, verificarHabilitacionFuec, deleteFuec, registrarCambio, listVehiculos, propietarioTieneVehiculo } from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import FechaInput from '../components/FechaInput'
import BotonExcel from '../components/BotonExcel'

// Rango de fechas según el periodo elegido.
function rango(periodo) {
  const hoy = new Date()
  const iso = (d) => d.toISOString().slice(0, 10)
  if (periodo === 'hoy') return { desde: iso(hoy), hasta: iso(hoy) }
  if (periodo === '7') { const d = new Date(hoy); d.setDate(d.getDate() - 7); return { desde: iso(d), hasta: iso(hoy) } }
  if (periodo === 'mes') { const d = new Date(hoy.getFullYear(), hoy.getMonth(), 1); return { desde: iso(d), hasta: iso(hoy) } }
  return { desde: '', hasta: '' }
}

export default function Fuec() {
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const { esAdmin, esPropietario, propietarioId } = useAuth()
  const [f, setF] = useState({ placa: '', movil: '', contrato_hijo: '', contrato_maestro: '', periodo: 'todos', desde: '', hasta: '' })
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [aviso, setAviso] = useState('')

  async function cargar(filtros = {}) {
    setLoading(true)
    setBuscado(true)
    try {
      const estado = { ...f, ...filtros }
      // Si eliges fechas manuales tienen prioridad; si no, se usa el periodo.
      const rango_ = (estado.desde || estado.hasta) ? { desde: estado.desde, hasta: estado.hasta } : rango(estado.periodo)
      let lista = await listFuec({ empresaId: empresa?.id, placa: estado.placa, movil: estado.movil, contrato_hijo: estado.contrato_hijo, contrato_maestro: estado.contrato_maestro, desde: rango_.desde, hasta: rango_.hasta })
      // El propietario SOLO ve los FUEC de sus vehículos.
      if (esPropietario) {
        if (!propietarioId) { lista = [] }
        else {
          const vs = await listVehiculos({ empresaId: empresa?.id }).catch(() => [])
          const mios = new Set(vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)).map((v) => String(v.id)))
          lista = lista.filter((r) => mios.has(String(r.vehiculo_id)))
        }
      }
      setRows(lista)
    } finally { setLoading(false) }
  }

  // Descarga según el FILTRO actual (placa/móvil/contratos/periodo), SIN darle "Buscar".
  async function descargar() {
    try {
      const estado = { ...f }
      const rango_ = (estado.desde || estado.hasta) ? { desde: estado.desde, hasta: estado.hasta } : rango(estado.periodo)
      let lista = await listFuec({ empresaId: empresa?.id, placa: estado.placa, movil: estado.movil, contrato_hijo: estado.contrato_hijo, contrato_maestro: estado.contrato_maestro, desde: rango_.desde, hasta: rango_.hasta })
      if (esPropietario) {
        if (!propietarioId) { lista = [] }
        else {
          const vs = await listVehiculos({ empresaId: empresa?.id }).catch(() => [])
          const mios = new Set(vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)).map((v) => String(v.id)))
          lista = lista.filter((r) => mios.has(String(r.vehiculo_id)))
        }
      }
      if (!lista.length) { alert('No hay FUEC para descargar con el filtro actual.'); return }
      exportFuecCsv(lista)
    } catch (e) { alert('No se pudo descargar. ' + (e?.message || '')) }
  }

  async function duplicar(id) {
    setAviso('')
    const f = await getFuec(id)
    const avisos = await verificarHabilitacionFuec(f)
    if (avisos.length) { setAviso('No se puede duplicar. ' + avisos.join(' ')); return }
    // Abre el FUEC para editar antes de guardar la copia (no duplica directo).
    navigate(`/fuec/duplicar/${id}`)
  }

  async function eliminar(r) {
    if (!esAdmin) { alert('Solo el superadministrador puede eliminar un FUEC.'); return }
    if (!window.confirm(`¿Eliminar el FUEC ${r.no_maestro}-${r.contrato_hijo}? Esta acción no se puede deshacer.`)) return
    registrarCambio({ accion: 'eliminar', entidad: 'FUEC', descripcion: `${r.no_maestro || ''}-${r.contrato_hijo || ''}`, empresa_id: r.empresa_id })
    await deleteFuec(r.id); cargar()
  }

  const totalConductores = rows.reduce((s, r) => s + (r.conductores?.length || 0), 0)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">FUEC</h1>
        <p className="mt-1 text-sm text-ink-soft">Formato Único de Extracto del Contrato. Genera, consulta e imprime.</p>
      </div>

      {aviso && <div className="rounded-xl bg-coral-400/15 px-4 py-3 text-sm font-medium text-coral-500">⚠️ {aviso}</div>}

      {/* Filtros */}
      <form onSubmit={(e) => { e.preventDefault(); cargar() }} className="card p-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><label className="label">Placa</label><input className="input" value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value })} /></div>
          <div><label className="label">Móvil</label><input className="input" value={f.movil} onChange={(e) => setF({ ...f, movil: e.target.value })} /></div>
          <div><label className="label">Contrato hijo</label><input className="input" value={f.contrato_hijo} onChange={(e) => setF({ ...f, contrato_hijo: e.target.value })} /></div>
          <div><label className="label">Contrato maestro</label><input className="input" value={f.contrato_maestro} onChange={(e) => setF({ ...f, contrato_maestro: e.target.value })} /></div>
          <div><label className="label">Periodo</label>
            <select className="input" value={f.periodo} disabled={!!(f.desde || f.hasta)}
              onChange={(e) => { setF({ ...f, periodo: e.target.value }); cargar({ periodo: e.target.value }) }}>
              <option value="todos">Todos</option>
              <option value="hoy">Hoy</option>
              <option value="7">Últimos 7 días</option>
              <option value="mes">Este mes</option>
            </select>
          </div>
          <div><label className="label">Fecha inicio</label>
            <FechaInput value={f.desde} onChange={(v) => setF({ ...f, desde: v })} />
          </div>
          <div><label className="label">Fecha final</label>
            <FechaInput value={f.hasta} onChange={(v) => setF({ ...f, hasta: v })} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" className="btn-primary">🔍 Buscar</button>
          <button type="button" className="btn-accent" onClick={() => navigate('/fuec/nuevo')}>+ Nuevo</button>
          <BotonExcel onClick={descargar}>Descargar</BotonExcel>
          {(f.desde || f.hasta) && (
            <button type="button" className="btn-ghost" onClick={() => { const n = { ...f, desde: '', hasta: '' }; setF(n); cargar(n) }}>Limpiar fechas</button>
          )}
        </div>
      </form>

      {/* Resultados — solo después de buscar */}
      {buscado && (
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cloud-line px-4 py-3">
          <h2 className="font-display text-sm font-bold text-ink">Resultados</h2>
          <div className="flex gap-2 text-xs font-bold text-ink-soft">
            <span className="rounded-full bg-cloud px-2.5 py-1">FUEC: {rows.length}</span>
            <span className="rounded-full bg-cloud px-2.5 py-1">Conductores: {totalConductores}</span>
          </div>
        </div>

        {loading ? (
          <p className="px-4 py-10 text-center text-sm text-ink-faint">Cargando…</p>
        ) : rows.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-semibold text-ink">Sin resultados</p>
            <p className="mt-1 text-sm text-ink-soft">Genera tu primer FUEC con el botón “Nuevo”.</p>
          </div>
        ) : (
          <>
          {/* TARJETAS (celular) */}
          <div className="flex flex-col gap-3 p-3 md:hidden">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-cloud-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-ink">{r.placa}{r.movil ? ` · Móvil ${r.movil}` : ''}</h3>
                    <p className="truncate text-xs text-ink-soft">{r.contratante_nombre || ocasionalTexto(r) || '—'}</p>
                    <p className="text-xs text-ink-faint">Maestro {r.no_maestro || '—'} · Hijo {r.contrato_hijo}</p>
                    <p className="text-xs text-ink-faint tabular-nums">Vigencia: {r.vigencia_inicio} → {r.vigencia_fin}</p>
                    {(() => {
                      const it = (r.itinerarios || [])[0] || {}
                      const ruta = (it.ciudad_origen && it.ciudad_destino)
                        ? `${it.ciudad_origen} → ${it.ciudad_destino}`
                        : (r.origen_destino || '')
                      return ruta ? <p className="mt-0.5 truncate text-xs font-semibold text-brand-700">📍 {ruta}</p> : null
                    })()}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => navigate(`/fuec/${r.id}/imprimir`)} className="btn-ghost flex-1 !py-1.5 text-xs">🖨️ Imprimir</button>
                  <button onClick={() => navigate(`/fuec/${r.id}`)} className="btn-ghost flex-1 !py-1.5 text-xs">✏️ Editar</button>
                  <button onClick={() => duplicar(r.id)} className="btn-ghost flex-1 !py-1.5 text-xs">📑 Duplicar</button>
                  {esAdmin && <button onClick={() => eliminar(r)} className="btn-ghost flex-1 !py-1.5 text-xs text-coral-500">🗑️ Eliminar</button>}
                </div>
              </div>
            ))}
          </div>

          {/* TABLA (computador) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-cloud-line text-left text-xs uppercase tracking-wide text-ink-faint">
                  <th className="px-3 py-3 font-bold">No. Maestro</th>
                  <th className="px-3 py-3 font-bold">C. Hijo</th>
                  <th className="px-3 py-3 font-bold">Placa</th>
                  <th className="px-3 py-3 font-bold">Móvil</th>
                  <th className="px-3 py-3 font-bold">Tipo de contrato</th>
                  <th className="px-3 py-3 font-bold">Contratante</th>
                  <th className="px-3 py-3 font-bold">Vigencia</th>
                  <th className="px-3 py-3 font-bold">Itinerario</th>
                  <th className="px-3 py-3 font-bold">Fecha</th>
                  <th className="px-3 py-3 font-bold text-center">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-cloud-line last:border-0 align-top hover:bg-cloud/60">
                    <td className="px-3 py-3 font-semibold tabular-nums text-ink">{r.no_maestro || '—'}</td>
                    <td className="px-3 py-3 font-semibold tabular-nums text-brand-600">{r.contrato_hijo}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold text-ink">{r.placa}</td>
                    <td className="px-3 py-3 tabular-nums text-ink-soft">{r.movil}</td>
                    <td className="px-3 py-3 text-xs font-semibold text-ink max-w-[200px]">{tipoContratoCorto(r)}</td>
                    <td className="px-3 py-3 text-ink max-w-[160px]">{r.contratante_nombre || ocasionalTexto(r) || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-ink-soft tabular-nums">{r.vigencia_inicio}<br />{r.vigencia_fin}</td>
                    <td className="px-3 py-3 text-xs text-ink max-w-[150px]">{itinerarioTexto(r)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-ink-soft tabular-nums">{(r.created_at || '').slice(0, 10)}</td>
                    <td className="px-3 py-3">
                      <div className="mx-auto flex w-[116px] flex-col gap-1.5">
                        <button title="Imprimir" onClick={() => navigate(`/fuec/${r.id}/imprimir`)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cloud-line px-2 py-1.5 text-xs font-semibold text-ink transition hover:bg-brand-50 hover:border-brand-300"><span>🖨️</span><span>Imprimir</span></button>
                        <button title="Editar" onClick={() => navigate(`/fuec/${r.id}`)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cloud-line px-2 py-1.5 text-xs font-semibold text-ink transition hover:bg-brand-50 hover:border-brand-300"><span>✏️</span><span>Editar</span></button>
                        <button title="Duplicar" onClick={() => duplicar(r.id)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cloud-line px-2 py-1.5 text-xs font-semibold text-ink transition hover:bg-brand-50 hover:border-brand-300"><span>📑</span><span>Duplicar</span></button>{/* abre para editar antes de guardar */}
                        {/* ⚠️ SOLO PRUEBAS */}
                        {esAdmin && <button title="Eliminar" onClick={() => eliminar(r)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-coral-400/40 px-2 py-1.5 text-xs font-semibold text-coral-500 transition hover:bg-coral-400/10"><span>🗑️</span><span>Eliminar</span></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
      )}
    </div>
  )
}

// Texto corto para la columna "Tipo de contrato".
function tipoContratoCorto(r) {
  if (r.tipo_contrato) return r.tipo_contrato
  const t = (r.objeto_contrato || '').trim()
  if (!t) return '—'
  return t.length > 60 ? t.slice(0, 60) + '…' : t
}
