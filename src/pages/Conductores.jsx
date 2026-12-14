import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listConductores, exportConductoresCsv, nombreConductor, deleteConductor, registrarCambio, probarNotificacion, autoInactivarPorFuec, reactivarConductor, FUEC_INACTIVIDAD_MESES, listVehiculos, propietarioTieneVehiculo, listDocsEntidadPendientes } from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import BotonExcel from '../components/BotonExcel'
import DocumentosEntidad from '../components/DocumentosEntidad'

// Módulo 4.2 — Consulta de conductores (empleados).
export default function Conductores() {
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const { esPropietario, esAdmin, propietarioId, rol, nombreUsuario, user } = useAuth()
  const puedeAprobar = esAdmin || rol === 'admin_empresa' || rol === 'operativo'
  const puedeSubir = puedeAprobar || rol === 'propietario'
  const revisor = nombreUsuario || user?.email || ''
  const [docCond, setDocCond] = useState(null)   // conductor para ver/subir documentos
  const [pendIds, setPendIds] = useState(() => new Set())
  async function cargarPendientes() {
    if (!puedeAprobar) return
    const p = await listDocsEntidadPendientes({ empresaId: empresa?.id, entidad: 'conductor' }).catch(() => [])
    setPendIds(new Set(p.map((d) => String(d.entidad_id))))
  }
  const [documento, setDocumento] = useState('')
  const [nombre, setNombre] = useState('')
  const [estado, setEstado] = useState('todos')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [buscado, setBuscado] = useState(false)
  const [probando, setProbando] = useState(null)
  const [avisoAuto, setAvisoAuto] = useState(null)

  async function probar(c) {
    setProbando(c.id)
    const r = await probarNotificacion({ conductorId: c.id, empresaId: empresa?.id })
    setProbando(null)
    if (!r.ok) { alert(`⚠️ No se pudo enviar.\nDetalle: ${r.error}\n\n(Si dice "not found", falta desplegar el edge function "notificar-ruta" en Supabase.)`); return }
    if (r.enviados > 0) alert(`✅ Notificación enviada a ${r.enviados} dispositivo(s) de ${nombreConductor(c)}. Revisa que le haya llegado.`)
    else alert(`⚠️ ${nombreConductor(c)} no tiene avisos activados (0 dispositivos). Debe entrar a su app y tocar "Activar avisos".`)
  }

  async function consultar(e) {
    e?.preventDefault()
    setLoading(true)
    setBuscado(true)
    try {
      // Inactivación automática de vehículos/conductores sin FUEC por 3 meses.
      if (esAdmin && empresa?.id) {
        const r = await autoInactivarPorFuec({ empresaId: empresa.id }).catch(() => null)
        if (r && (r.vehiculos.length || r.conductores.length)) setAvisoAuto(r)
      }
      const condP = listConductores({ empresaId: empresa?.id, documento, nombre, estado: estado === 'todos' ? '' : estado })
      let lista
      // El propietario SOLO ve los conductores asignados a sus vehículos.
      if (esPropietario) {
        if (!propietarioId) { lista = [] }
        else {
          // Conductores y vehículos EN PARALELO (son independientes).
          const [cond, vs] = await Promise.all([condP, listVehiculos({ empresaId: empresa?.id }).catch(() => [])])
          const mios = vs.filter((v) => propietarioTieneVehiculo(v, propietarioId))
          const condIds = new Set()
          mios.forEach((v) => (v.conductores_asignados || []).forEach((a) => condIds.add(String(a.id))))
          lista = cond.filter((c) => condIds.has(String(c.id)))
        }
      } else {
        lista = await condP
      }
      setRows(lista)
      cargarPendientes()
    } finally {
      setLoading(false)
    }
  }

  // Descarga directamente según el FILTRO actual (documento/nombre/estado), SIN necesidad
  // de darle "Buscar" primero. Trae esos datos de la base y los exporta.
  async function descargar() {
    try {
      const condP = listConductores({ empresaId: empresa?.id, documento, nombre, estado: estado === 'todos' ? '' : estado })
      let lista
      if (esPropietario) {
        if (!propietarioId) { lista = [] }
        else {
          const [cond, vs] = await Promise.all([condP, listVehiculos({ empresaId: empresa?.id }).catch(() => [])])
          const mios = vs.filter((v) => propietarioTieneVehiculo(v, propietarioId))
          const condIds = new Set()
          mios.forEach((v) => (v.conductores_asignados || []).forEach((a) => condIds.add(String(a.id))))
          lista = cond.filter((c) => condIds.has(String(c.id)))
        }
      } else {
        lista = await condP
      }
      if (!lista.length) { alert('No hay conductores para descargar con el filtro actual.'); return }
      exportConductoresCsv(lista, empresa)
    } catch (e) { alert('No se pudo descargar. ' + (e?.message || '')) }
  }

  // Al volver a esta pestaña, si ya hay una búsqueda hecha, se vuelve a consultar
  // para ver los datos frescos (p. ej. un conductor que actualizó su teléfono/dirección
  // al registrarse): así aparece solo, sin volver a buscar.
  useEffect(() => {
    const refrescar = () => { if (document.visibilityState !== 'hidden' && buscado) consultar() }
    window.addEventListener('focus', refrescar)
    document.addEventListener('visibilitychange', refrescar)
    return () => { window.removeEventListener('focus', refrescar); document.removeEventListener('visibilitychange', refrescar) }
  }, [buscado, documento, nombre, estado, empresa?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function eliminar(c) {
    if (!window.confirm(`¿Eliminar al conductor ${nombreConductor(c)}? Esta acción no se puede deshacer.`)) return
    registrarCambio({ accion: 'eliminar', entidad: 'Conductor', descripcion: nombreConductor(c), empresa_id: c.empresa_id })
    await deleteConductor(c.id); consultar()
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Conductores</h1>
        <p className="mt-1 text-sm text-ink-soft">Administra a los conductores de la empresa y sus documentos.</p>
      </div>

      {/* Aviso de inactivación automática por falta de FUEC (3 meses). */}
      {avisoAuto && (avisoAuto.vehiculos.length > 0 || avisoAuto.conductores.length > 0) && (
        <div className="card border border-amber-300/60 bg-amber-50/70 p-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold text-amber-700">Inactivación automática por {FUEC_INACTIVIDAD_MESES} meses sin FUEC</p>
              {avisoAuto.conductores.length > 0 && (
                <p className="mt-1 text-ink-soft"><b>Conductores:</b> {avisoAuto.conductores.join(', ')}</p>
              )}
              {avisoAuto.vehiculos.length > 0 && (
                <p className="mt-1 text-ink-soft"><b>Vehículos:</b> {avisoAuto.vehiculos.join(', ')}</p>
              )}
              <p className="mt-2 text-ink-faint">Puedes reactivar cualquiera con el botón <b>Reactivar</b> (filtra por <b>Inactivos</b>). Reactivar le da {FUEC_INACTIVIDAD_MESES} meses más.</p>
            </div>
            <button className="btn-ghost flex-none !px-3 !py-1.5 text-xs" onClick={() => setAvisoAuto(null)}>Entendido</button>
          </div>
        </div>
      )}

      {/* Filtros */}
      <form onSubmit={consultar} className="card p-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="f-doc">Documento</label>
            <input id="f-doc" className="input" autoComplete="off" value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="N° de documento" />
          </div>
          <div>
            <label className="label" htmlFor="f-nom">Nombre</label>
            <input id="f-nom" className="input" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombres o apellidos" />
          </div>
          <div>
            <label className="label" htmlFor="f-est">Estado</label>
            <select id="f-est" className="input" value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="todos">Todos</option>
              <option value="activo">Activos</option>
              <option value="inactivo">Inactivos</option>
            </select>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" className="btn-primary">🔍 Consultar</button>
          {!esPropietario && <button type="button" className="btn-accent" onClick={() => navigate('/conductores/nuevo')}>+ Nuevo</button>}
          <BotonExcel onClick={descargar} />
        </div>
      </form>

      {/* Resultados — solo después de consultar */}
      {buscado && (
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-cloud-line px-4 py-3">
            <h2 className="font-display text-sm font-bold text-ink">Resultados</h2>
            <span className="rounded-full bg-cloud px-2.5 py-1 text-xs font-bold text-ink-soft">{rows.length} registro{rows.length !== 1 ? 's' : ''}</span>
          </div>

          {loading ? (
            <p className="px-4 py-10 text-center text-sm text-ink-faint">Cargando…</p>
          ) : rows.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm font-semibold text-ink">Sin resultados</p>
              <p className="mt-1 text-sm text-ink-soft">Prueba con otros filtros o registra uno con “Nuevo”.</p>
            </div>
          ) : (
            <>
            {/* TARJETAS (celular) */}
            <div className="flex flex-col gap-3 p-3 md:hidden">
              {rows.map((c) => (
                <div key={c.id} className="rounded-xl border border-cloud-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-ink">{nombreConductor(c)}</h3>
                      <p className="text-xs text-ink-soft">Doc: {c.documento || '—'}{c.celular ? ` · ${c.celular}` : ''}</p>
                      <p className="text-xs text-ink-faint">Lic: {c.licencia_numero || '—'}{c.categoria_licencia ? ` · ${c.categoria_licencia}` : ''}</p>
                    </div>
                    {c.estado_habilitacion === 'inactivo'
                      ? <span className="pill flex-none bg-coral-400/15 text-coral-500">Inactivo</span>
                      : <span className="pill flex-none bg-mint-500/15 text-mint-600">Activo</span>}
                  </div>
                  <div className="mt-3 flex gap-2">
                    {esAdmin && c.estado_habilitacion === 'inactivo' && (
                      <button className="btn-ghost flex-1 !py-1.5 text-xs text-mint-600" title={`Reactivar (le da ${FUEC_INACTIVIDAD_MESES} meses más)`} onClick={async () => { await reactivarConductor(c.id); consultar() }}>↺ Reactivar</button>
                    )}
                    <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => navigate(`/conductores/${c.id}`)}>{esPropietario ? '👁 Ver' : '✎ Editar'}</button>
                    {puedeSubir && <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => setDocCond(c)}>📄 Docs{pendIds.has(String(c.id)) ? ' 🔴' : ''}</button>}
                    {esAdmin && <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={probando === c.id} onClick={() => probar(c)}>{probando === c.id ? '⏳' : '🔔'}</button>}
                    {esAdmin && <button className="btn-ghost !px-3 !py-1.5 text-xs text-coral-500" onClick={() => eliminar(c)}>🗑️</button>}
                  </div>
                </div>
              ))}
            </div>

            {/* TABLA (computador) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-cloud-line text-left text-xs uppercase tracking-wide text-ink-faint">
                    <th className="px-4 py-3 font-bold">Documento</th>
                    <th className="px-4 py-3 font-bold">Nombre</th>
                    <th className="px-4 py-3 font-bold">Celular</th>
                    <th className="px-4 py-3 font-bold">Licencia</th>
                    <th className="px-4 py-3 font-bold">Cat.</th>
                    <th className="px-4 py-3 font-bold">Habilitación</th>
                    <th className="px-4 py-3 font-bold"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="border-b border-cloud-line last:border-0 hover:bg-cloud/60">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-ink">{c.documento || '—'}</td>
                      <td className="px-4 py-3 text-ink">{nombreConductor(c)}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-soft">{c.celular || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-soft">{c.licencia_numero || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {c.categoria_licencia ? <span className="pill bg-brand-50 text-brand-600">{c.categoria_licencia}</span> : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {c.estado_habilitacion === 'inactivo'
                          ? <span className="pill bg-coral-400/15 text-coral-500">Inactivo</span>
                          : <span className="pill bg-mint-500/15 text-mint-600">Activo</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="flex justify-end gap-1">
                          {esAdmin && c.estado_habilitacion === 'inactivo' && (
                            <button className="btn-ghost !px-3 !py-1.5 text-xs text-mint-600" title={`Reactivar (le da ${FUEC_INACTIVIDAD_MESES} meses más)`} onClick={async () => { await reactivarConductor(c.id); consultar() }}>↺ Reactivar</button>
                          )}
                          <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => navigate(`/conductores/${c.id}`)}>{esPropietario ? '👁 Ver' : '✎ Editar'}</button>
                          {puedeSubir && <button className="btn-ghost !px-2 !py-1.5 text-xs" title="Documentos del conductor" onClick={() => setDocCond(c)}>📄 Docs{pendIds.has(String(c.id)) ? ' 🔴' : ''}</button>}
                          {esAdmin && <button className="btn-ghost !px-2 !py-1.5 text-xs" title="Enviar notificación de prueba" disabled={probando === c.id} onClick={() => probar(c)}>{probando === c.id ? '⏳' : '🔔 Probar'}</button>}
                          {/* ⚠️ SOLO PRUEBAS · el propietario no puede eliminar */}
                          {esAdmin && <button className="btn-ghost !px-2 !py-1.5 text-xs text-coral-500" title="Eliminar" onClick={() => eliminar(c)}>🗑️</button>}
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

      {docCond && (
        <DocumentosEntidad
          empresa={empresa} entidad="conductor" entidadId={docCond.id}
          titulo={nombreConductor(docCond)} nombreRef={nombreConductor(docCond)}
          puedeSubir={puedeSubir} puedeAprobar={puedeAprobar} esAdmin={esAdmin}
          revisor={revisor} subidoRol={rol} onClose={() => { setDocCond(null); cargarPendientes() }}
        />
      )}
    </div>
  )
}
