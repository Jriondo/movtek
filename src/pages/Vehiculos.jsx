import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listVehiculos, exportVehiculosCsv, propietarioTieneVehiculo, deleteVehiculo, autoInactivarPorFuec, reactivarVehiculo, FUEC_INACTIVIDAD_MESES } from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import BotonExcel from '../components/BotonExcel'
import BotonEliminar from '../components/BotonEliminar'
import HojaVidaVehiculo, { DocsPendientes } from '../components/HojaVidaVehiculo'
import CatalogoVehiculosModal from '../components/CatalogoVehiculosModal'

// Módulo 4.5 — Consulta de vehículos.
export default function Vehiculos() {
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const { esPropietario, propietarioId, esAdmin, rol, nombreUsuario, usernameUsuario } = useAuth()
  const puedeGestionar = esAdmin || rol === 'admin_empresa' || rol === 'operativo'
  const revisor = nombreUsuario || usernameUsuario || 'Administrativo'
  const [hojaVida, setHojaVida] = useState(null)
  const [placa, setPlaca] = useState('')
  const [movil, setMovil] = useState('')
  const [estado, setEstado] = useState('activo')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [avisoAuto, setAvisoAuto] = useState(null)

  async function cargar(filtros) {
    setLoading(true)
    setBuscado(true)
    try {
      // Inactivación automática de vehículos/conductores sin FUEC por 3 meses.
      if (esAdmin && empresa?.id) {
        const r = await autoInactivarPorFuec({ empresaId: empresa.id }).catch(() => null)
        if (r && (r.vehiculos.length || r.conductores.length)) setAvisoAuto(r)
      }
      const f = filtros || { estado }
      let vs = await listVehiculos({ empresaId: empresa?.id, ...f })
      // El propietario solo ve SUS vehículos (propietario o tenedor).
      if (esPropietario) vs = propietarioId ? vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)) : []
      setRows(vs)
    } finally {
      setLoading(false)
    }
  }

  function buscar(e) {
    e?.preventDefault()
    cargar({ placa, movil, estado })
  }

  // Descarga directamente según el FILTRO actual (placa/móvil/estado), SIN darle "Buscar".
  // Ej.: con Estado = Activos, descarga solo los activos.
  async function descargar() {
    try {
      let vs = await listVehiculos({ empresaId: empresa?.id, placa, movil, estado })
      if (esPropietario) vs = propietarioId ? vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)) : []
      if (!vs.length) { alert('No hay vehículos para descargar con el filtro actual.'); return }
      exportVehiculosCsv(vs, empresa)
    } catch (e) { alert('No se pudo descargar. ' + (e?.message || '')) }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Vehículos</h1>
        <p className="mt-1 text-sm text-ink-soft">Flota de la empresa, con su propietario y empresa transportadora.</p>
      </div>

      {/* Aviso de inactivación automática por falta de FUEC (3 meses). */}
      {avisoAuto && (avisoAuto.vehiculos.length > 0 || avisoAuto.conductores.length > 0) && (
        <div className="card border border-amber-300/60 bg-amber-50/70 p-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold text-amber-700">Inactivación automática por {FUEC_INACTIVIDAD_MESES} meses sin FUEC</p>
              {avisoAuto.vehiculos.length > 0 && (
                <p className="mt-1 text-ink-soft"><b>Vehículos:</b> {avisoAuto.vehiculos.join(', ')}</p>
              )}
              {avisoAuto.conductores.length > 0 && (
                <p className="mt-1 text-ink-soft"><b>Conductores:</b> {avisoAuto.conductores.join(', ')}</p>
              )}
              <p className="mt-2 text-ink-faint">Puedes reactivar cualquiera con el botón <b>Reactivar</b> (filtra por <b>Inactivos</b>). Reactivar le da {FUEC_INACTIVIDAD_MESES} meses más.</p>
            </div>
            <button className="btn-ghost flex-none !px-3 !py-1.5 text-xs" onClick={() => setAvisoAuto(null)}>Entendido</button>
          </div>
        </div>
      )}

      {/* Cola de documentos por revisar (admin / operativo) */}
      {puedeGestionar && <DocsPendientes empresa={empresa} revisor={revisor} />}

      {/* Filtros */}
      <form onSubmit={buscar} className="card p-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="f-placa">Placa</label>
            <input id="f-placa" className="input" autoComplete="off" value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="Ej. PBA-4471" />
          </div>
          <div>
            <label className="label" htmlFor="f-movil">Móvil (N° interno)</label>
            <input id="f-movil" className="input" value={movil} onChange={(e) => setMovil(e.target.value)} placeholder="Ej. 28" />
          </div>
          <div>
            <label className="label" htmlFor="f-estado">Estado</label>
            <select id="f-estado" className="input" value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="activo">Activos</option>
              <option value="inactivo">Inactivos</option>
              <option value="">Todos</option>
            </select>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" className="btn-primary">🔍 Buscar</button>
          {!esPropietario && <button type="button" className="btn-accent" onClick={() => navigate('/vehiculos/nuevo')}>+ Nuevo</button>}
          {esAdmin && <button type="button" className="btn-ghost" onClick={() => setCatOpen(true)} title="Agregar líneas que falten por marca">⚙️ Líneas por marca</button>}
          <BotonExcel onClick={descargar} />
        </div>
      </form>

      {/* Resultados — solo después de buscar */}
      {buscado && (
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-cloud-line px-4 py-3">
          <h2 className="font-display text-sm font-bold text-ink">Resultados</h2>
          <span className="rounded-full bg-cloud px-2.5 py-1 text-xs font-bold text-ink-soft">{rows.length} vehículo{rows.length !== 1 ? 's' : ''}</span>
        </div>

        {loading ? (
          <p className="px-4 py-10 text-center text-sm text-ink-faint">Cargando…</p>
        ) : rows.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-semibold text-ink">Sin resultados</p>
            <p className="mt-1 text-sm text-ink-soft">Registra tu primer vehículo con el botón “Nuevo”.</p>
          </div>
        ) : (
          <>
          {/* TARJETAS (celular) */}
          <div className="flex flex-col gap-3 p-3 md:hidden">
            {rows.map((v) => (
              <div key={v.id} className="rounded-xl border border-cloud-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-ink">{v.placa || '—'}{v.numero_interno ? ` · Móvil ${v.numero_interno}` : ''}</h3>
                    <p className="truncate text-xs uppercase text-ink-soft">{[v.marca, v.linea].filter(Boolean).join(' ') || '—'}{v.modelo ? ` · ${v.modelo}` : ''}</p>
                    <p className="text-xs text-ink-faint">{(v.clase || '').toUpperCase() || '—'}{v.vehiculo_servicio ? ` · ${v.vehiculo_servicio}` : ''}</p>
                  </div>
                  {v.estado === 'inactivo'
                    ? <span className="pill flex-none bg-coral-400/15 text-coral-500">Inactivo</span>
                    : <span className="pill flex-none bg-mint-500/15 text-mint-600">Activo</span>}
                </div>
                <div className="mt-3 flex gap-2">
                  {puedeGestionar && v.estado === 'inactivo' && (
                    <button className="btn-ghost flex-1 !py-1.5 text-xs text-mint-600" title={`Reactivar (le da ${FUEC_INACTIVIDAD_MESES} meses más)`} onClick={async () => { await reactivarVehiculo(v.id); cargar({ placa, movil, estado }) }}>↺ Reactivar</button>
                  )}
                  <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => navigate(`/vehiculos/${v.id}`)}>{esPropietario ? '👁 Ver' : '✎ Editar'}</button>
                  <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => setHojaVida(v)}>🚗 Hoja de vida</button>
                  <BotonEliminar nombre={`el vehículo ${v.placa || ''}`.trim()} onConfirm={async () => { await deleteVehiculo(v.id); cargar({ placa, movil, estado }) }} />
                </div>
              </div>
            ))}
          </div>

          {/* TABLA (computador) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-cloud-line text-left text-xs uppercase tracking-wide text-ink-faint">
                  <th className="px-4 py-3 font-bold">Placa</th>
                  <th className="px-4 py-3 font-bold">Móvil</th>
                  <th className="px-4 py-3 font-bold">Clase</th>
                  <th className="px-4 py-3 font-bold">Marca / Línea</th>
                  <th className="px-4 py-3 font-bold">Modelo</th>
                  <th className="px-4 py-3 font-bold">Servicio</th>
                  <th className="px-4 py-3 font-bold">Estado</th>
                  <th className="px-4 py-3 font-bold"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id} className="border-b border-cloud-line last:border-0 hover:bg-cloud/60">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-ink">{v.placa || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-soft">{v.numero_interno || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{(v.clase || '').toUpperCase() || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 uppercase text-ink">{[v.marca, v.linea].filter(Boolean).join(' ') || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-soft">{v.modelo || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="pill bg-brand-50 text-brand-600">{v.vehiculo_servicio || '—'}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {v.estado === 'inactivo'
                        ? <span className="pill bg-coral-400/15 text-coral-500">Inactivo</span>
                        : <span className="pill bg-mint-500/15 text-mint-600">Activo</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {puedeGestionar && v.estado === 'inactivo' && (
                        <button className="btn-ghost mr-1 !px-3 !py-1.5 text-xs text-mint-600" title={`Reactivar (le da ${FUEC_INACTIVIDAD_MESES} meses más)`} onClick={async () => { await reactivarVehiculo(v.id); cargar({ placa, movil, estado }) }}>↺ Reactivar</button>
                      )}
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => navigate(`/vehiculos/${v.id}`)}>{esPropietario ? '👁 Ver' : '✎ Editar'}</button>
                      <button className="btn-ghost ml-1 !px-3 !py-1.5 text-xs" onClick={() => setHojaVida(v)} title="Hoja de vida y documentos">🚗 Hoja de vida</button>
                      <BotonEliminar className="ml-1" nombre={`el vehículo ${v.placa || ''}`.trim()} onConfirm={async () => { await deleteVehiculo(v.id); cargar({ placa, movil, estado }) }} />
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

      {hojaVida && (
        <HojaVidaVehiculo empresa={empresa} vehiculo={hojaVida} puedeGestionar={puedeGestionar} esAdmin={esAdmin} revisor={revisor} onClose={() => setHojaVida(null)} onCambiarVehiculo={puedeGestionar ? (v) => setHojaVida(v) : undefined} />
      )}

      {catOpen && <CatalogoVehiculosModal empresa={empresa} onClose={() => setCatOpen(false)} />}
    </div>
  )
}
