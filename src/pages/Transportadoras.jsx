import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listTransportadoras, exportTransportadorasCsv, nombreTransportadora, deleteTransportadora, listDocsEntidadPendientes } from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import BotonExcel from '../components/BotonExcel'
import BotonEliminar from '../components/BotonEliminar'
import DocumentosEntidad from '../components/DocumentosEntidad'

// Módulo 4.4 — Consulta de empresas transportadoras.
export default function Transportadoras() {
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const { esAdmin, rol, nombreUsuario, user } = useAuth()
  const puedeAprobar = esAdmin || rol === 'admin_empresa' || rol === 'operativo'
  const puedeSubir = puedeAprobar || rol === 'propietario'
  const revisor = nombreUsuario || user?.email || ''
  const [docTrans, setDocTrans] = useState(null)   // transportadora para ver/subir documentos
  const [pendIds, setPendIds] = useState(() => new Set())
  async function cargarPendientes() {
    if (!puedeAprobar) return
    const p = await listDocsEntidadPendientes({ empresaId: empresa?.id, entidad: 'transportadora' }).catch(() => [])
    setPendIds(new Set(p.map((d) => String(d.entidad_id))))
  }
  const [documento, setDocumento] = useState('')
  const [nombre, setNombre] = useState('')
  const [estado, setEstado] = useState('todos')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [buscado, setBuscado] = useState(false)

  async function buscar(e) {
    e?.preventDefault()
    setLoading(true)
    setBuscado(true)
    try {
      setRows(await listTransportadoras({ empresaId: empresa?.id, documento, nombre, estado: estado === 'todos' ? '' : estado }))
      cargarPendientes()
    } finally {
      setLoading(false)
    }
  }

  // Descarga según el FILTRO actual, SIN darle "Buscar" primero.
  async function descargar() {
    try {
      const lista = await listTransportadoras({ empresaId: empresa?.id, documento, nombre, estado: estado === 'todos' ? '' : estado })
      if (!lista.length) { alert('No hay transportadoras para descargar con el filtro actual.'); return }
      exportTransportadorasCsv(lista, empresa)
    } catch (e) { alert('No se pudo descargar. ' + (e?.message || '')) }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Empresas transportadoras</h1>
        <p className="mt-1 text-sm text-ink-soft">Registra las empresas transportadoras a las que se vinculan los vehículos.</p>
      </div>

      {/* Filtros */}
      <form onSubmit={buscar} className="card p-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="f-doc">Documento</label>
            <input id="f-doc" className="input" autoComplete="off" value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="N° de documento" />
          </div>
          <div>
            <label className="label" htmlFor="f-nom">Nombre</label>
            <input id="f-nom" className="input" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre o compañía" />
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
          <button type="submit" className="btn-primary">🔍 Buscar</button>
          <button type="button" className="btn-accent" onClick={() => navigate('/transportadoras/nuevo')}>+ Nuevo</button>
          <BotonExcel onClick={descargar} />
        </div>
      </form>

      {/* Resultados — solo después de buscar */}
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
              <p className="mt-1 text-sm text-ink-soft">Prueba con otros filtros o registra una con “Nuevo”.</p>
            </div>
          ) : (
            <>
            {/* TARJETAS (celular) */}
            <div className="flex flex-col gap-3 p-3 md:hidden">
              {rows.map((t) => (
                <div key={t.id} className="rounded-xl border border-cloud-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-ink">{nombreTransportadora(t)}</h3>
                      <p className="text-xs text-ink-soft">Doc: {t.documento || '—'}</p>
                      <p className="truncate text-xs text-ink-faint">{t.nombre_responsable || '—'}{t.correo ? ` · ${t.correo}` : ''}</p>
                    </div>
                    {t.estado === 'inactivo'
                      ? <span className="pill flex-none bg-coral-400/15 text-coral-500">Inactivo</span>
                      : <span className="pill flex-none bg-mint-500/15 text-mint-600">Activo</span>}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => navigate(`/transportadoras/${t.id}`)}>✎ Editar</button>
                    {puedeSubir && <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => setDocTrans(t)}>📄 Documentos{pendIds.has(String(t.id)) ? ' 🔴' : ''}</button>}
                    <BotonEliminar nombre={`la transportadora ${nombreTransportadora(t) || ''}`.trim()} onConfirm={async () => { await deleteTransportadora(t.id); buscar() }} />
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
                    <th className="px-4 py-3 font-bold">Nombre / Compañía</th>
                    <th className="px-4 py-3 font-bold">Responsable</th>
                    <th className="px-4 py-3 font-bold">Correo</th>
                    <th className="px-4 py-3 font-bold">Estado</th>
                    <th className="px-4 py-3 font-bold"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.id} className="border-b border-cloud-line last:border-0 hover:bg-cloud/60">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-ink">{t.documento || '—'}</td>
                      <td className="px-4 py-3 text-ink">{nombreTransportadora(t)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{t.nombre_responsable || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{t.correo || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {t.estado === 'inactivo'
                          ? <span className="pill bg-coral-400/15 text-coral-500">Inactivo</span>
                          : <span className="pill bg-mint-500/15 text-mint-600">Activo</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => navigate(`/transportadoras/${t.id}`)}>✎ Editar</button>
                        {puedeSubir && <button className="btn-ghost ml-1 !px-3 !py-1.5 text-xs" onClick={() => setDocTrans(t)}>📄 Documentos{pendIds.has(String(t.id)) ? ' 🔴' : ''}</button>}
                        <BotonEliminar className="ml-1" nombre={`la transportadora ${nombreTransportadora(t) || ''}`.trim()} onConfirm={async () => { await deleteTransportadora(t.id); buscar() }} />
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

      {docTrans && (
        <DocumentosEntidad
          empresa={empresa} entidad="transportadora" entidadId={docTrans.id}
          titulo={nombreTransportadora(docTrans)} nombreRef={nombreTransportadora(docTrans)}
          puedeSubir={puedeSubir} puedeAprobar={puedeAprobar} esAdmin={esAdmin}
          revisor={revisor} subidoRol={rol} onClose={() => { setDocTrans(null); cargarPendientes() }}
        />
      )}
    </div>
  )
}
