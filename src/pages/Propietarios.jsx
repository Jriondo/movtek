import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listPropietarios, exportPropietariosCsv, nombrePropietario, deletePropietario, registrarCambio, listUsuarios, saveUsuario, rolLabel } from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import BotonExcel from '../components/BotonExcel'

// Módulo 4.3 — Consulta de propietarios.
export default function Propietarios() {
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const { esAdmin, crearAccesoUsuario } = useAuth()
  const [documento, setDocumento] = useState('')
  const [nombre, setNombre] = useState('')
  const [estado, setEstado] = useState('todos')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [buscado, setBuscado] = useState(false)
  // Acceso a la app: qué propietarios ya tienen usuario, mensajes y fila en proceso.
  const [conAcceso, setConAcceso] = useState(new Set())
  const [accBusy, setAccBusy] = useState('')
  const [accMsg, setAccMsg] = useState(null) // { tipo:'ok'|'err', texto }

  async function cargarUsuarios() {
    const us = await listUsuarios({ empresaId: empresa?.id }).catch(() => [])
    setConAcceso(new Set(us.filter((u) => u.propietario_id).map((u) => String(u.propietario_id))))
  }

  async function consultar(e) {
    e?.preventDefault()
    setLoading(true)
    setBuscado(true)
    setAccMsg(null)
    try {
      const [ps] = await Promise.all([
        listPropietarios({ empresaId: empresa?.id, documento, nombre, estado: estado === 'todos' ? '' : estado }),
        cargarUsuarios(),
      ])
      setRows(ps)
    } finally {
      setLoading(false)
    }
  }

  // Al volver a esta pestaña, si ya hay una búsqueda hecha, se vuelve a consultar para
  // ver los datos frescos (p. ej. un propietario que actualizó su teléfono/dirección al
  // registrarse): así aparece solo, sin volver a buscar.
  useEffect(() => {
    const refrescar = () => { if (document.visibilityState !== 'hidden' && buscado) consultar() }
    window.addEventListener('focus', refrescar)
    document.addEventListener('visibilitychange', refrescar)
    return () => { window.removeEventListener('focus', refrescar); document.removeEventListener('visibilitychange', refrescar) }
  }, [buscado, documento, nombre, estado, empresa?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Da acceso a la app al propietario: crea su usuario con rol "propietario" (automático),
  // vinculado a su ficha, y le envía el correo para crear su contraseña. Así entra a SU app
  // (FUEC + Documentos), no a la plataforma de administración.
  async function darAcceso(p) {
    const correo = (p.correo || '').trim()
    if (!correo) {
      setAccMsg({ tipo: 'err', texto: `${nombrePropietario(p)} no tiene correo. Entra a “Editar”, agrégale un correo y vuelve a intentarlo.` })
      return
    }
    setAccBusy(p.id); setAccMsg(null)
    try {
      const todos = await listUsuarios({ empresaId: empresa?.id }).catch(() => [])
      const yaEnEmpresa = todos.find((u) => (u.email || '').trim().toLowerCase() === correo.toLowerCase() && String(u.empresa_id || '') === String(empresa?.id || ''))
      if (yaEnEmpresa && yaEnEmpresa.rol !== 'propietario') {
        setAccMsg({ tipo: 'err', texto: `El correo ${correo} ya lo usa otro usuario (${rolLabel(yaEnEmpresa.rol)}) en esta empresa. Usa otro correo o ajústalo en el módulo Usuarios.` })
        setAccBusy(''); return
      }
      await saveUsuario({
        id: yaEnEmpresa?.id || null,
        empresa_id: empresa?.id, rol: 'propietario', propietario_id: p.id,
        nombre: nombrePropietario(p), email: correo, estado: 'activo',
      })
      const res = await crearAccesoUsuario(correo)
      const reenvio = conAcceso.has(String(p.id))
      if (res?.ok || res?.demo) {
        setAccMsg({ tipo: 'ok', texto: `✅ ${reenvio ? 'Reenviamos el acceso' : 'Acceso creado'} para ${nombrePropietario(p)}. Le llegará un correo a ${correo} para crear su contraseña y entrar a SU app.` })
      } else {
        setAccMsg({ tipo: 'ok', texto: `✅ Acceso listo para ${nombrePropietario(p)}. Si no le llega el correo, puede usar “¿Olvidaste tu contraseña?” con ${correo}.` })
      }
      await cargarUsuarios()
    } catch (e) {
      setAccMsg({ tipo: 'err', texto: 'No se pudo crear el acceso. ' + (e?.message || '') })
    } finally { setAccBusy('') }
  }

  // Descarga a Excel respetando el filtro actual, sin necesidad de darle "Consultar".
  async function descargar() {
    try {
      const lista = await listPropietarios({ empresaId: empresa?.id, documento, nombre, estado: estado === 'todos' ? '' : estado }).catch(() => [])
      if (!lista.length) { alert('No hay propietarios para descargar con el filtro actual.'); return }
      exportPropietariosCsv(lista, empresa)
    } catch (e) { alert('No se pudo generar el Excel. ' + (e?.message || '')) }
  }

  async function eliminar(p) {
    if (!window.confirm(`¿Eliminar al propietario ${nombrePropietario(p)}? Esta acción no se puede deshacer.`)) return
    registrarCambio({ accion: 'eliminar', entidad: 'Propietario', descripcion: nombrePropietario(p), empresa_id: p.empresa_id })
    await deletePropietario(p.id); consultar()
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Propietarios</h1>
        <p className="mt-1 text-sm text-ink-soft">Administra a los propietarios de los vehículos de la empresa.</p>
      </div>

      {/* Filtros */}
      <form onSubmit={consultar} className="card p-4">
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
          <button type="submit" className="btn-primary">🔍 Consultar</button>
          <button type="button" className="btn-accent" onClick={() => navigate('/propietarios/nuevo')}>+ Nuevo</button>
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

          {accMsg && (
            <p className={`mx-4 mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${accMsg.tipo === 'ok' ? 'bg-mint-500/15 text-mint-600' : 'bg-coral-400/15 text-coral-500'}`}>{accMsg.texto}</p>
          )}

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
              {rows.map((p) => (
                <div key={p.id} className="rounded-xl border border-cloud-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-ink">{nombrePropietario(p)}</h3>
                      <p className="text-xs text-ink-soft">Doc: {p.documento || '—'}{p.celular ? ` · ${p.celular}` : ''}</p>
                      <p className="truncate text-xs text-ink-faint">{p.correo || '—'} · {p.tipo_persona === 'juridica' ? 'Jurídica' : 'Natural'}</p>
                    </div>
                    {p.estado === 'inactivo'
                      ? <span className="pill flex-none bg-coral-400/15 text-coral-500">Inactivo</span>
                      : <span className="pill flex-none bg-mint-500/15 text-mint-600">Activo</span>}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button className="btn-ghost flex-1 !py-1.5 text-xs" onClick={() => navigate(`/propietarios/${p.id}`)}>✎ Editar</button>
                    {esAdmin && <button className="btn-ghost !px-3 !py-1.5 text-xs text-coral-500" onClick={() => eliminar(p)}>🗑️</button>}
                  </div>
                  <button
                    className={`mt-2 w-full rounded-lg px-3 py-2 text-xs font-bold ${conAcceso.has(String(p.id)) ? 'bg-cloud text-ink-soft' : 'bg-brand-50 text-brand-600'}`}
                    disabled={accBusy === p.id}
                    onClick={() => darAcceso(p)}
                  >
                    {accBusy === p.id ? 'Enviando…' : (conAcceso.has(String(p.id)) ? '🔑 Acceso activo · reenviar' : '🔑 Dar acceso a la app')}
                  </button>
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
                    <th className="px-4 py-3 font-bold">Tipo</th>
                    <th className="px-4 py-3 font-bold">Celular</th>
                    <th className="px-4 py-3 font-bold">Correo</th>
                    <th className="px-4 py-3 font-bold">Estado</th>
                    <th className="px-4 py-3 font-bold"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="border-b border-cloud-line last:border-0 hover:bg-cloud/60">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-ink">{p.documento || '—'}</td>
                      <td className="px-4 py-3 text-ink">{nombrePropietario(p)}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="pill bg-brand-50 text-brand-600">{p.tipo_persona === 'juridica' ? 'Jurídica' : 'Natural'}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-soft">{p.celular || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{p.correo || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {p.estado === 'inactivo'
                          ? <span className="pill bg-coral-400/15 text-coral-500">Inactivo</span>
                          : <span className="pill bg-mint-500/15 text-mint-600">Activo</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            className={`rounded-lg !px-3 !py-1.5 text-xs font-bold ${conAcceso.has(String(p.id)) ? 'bg-cloud text-ink-soft' : 'bg-brand-50 text-brand-600'}`}
                            disabled={accBusy === p.id}
                            title={conAcceso.has(String(p.id)) ? 'Ya tiene acceso · reenviar correo' : 'Crear su acceso a la app (rol propietario)'}
                            onClick={() => darAcceso(p)}
                          >
                            {accBusy === p.id ? 'Enviando…' : (conAcceso.has(String(p.id)) ? '🔑 Acceso ✓' : '🔑 Dar acceso')}
                          </button>
                          <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => navigate(`/propietarios/${p.id}`)}>✎ Editar</button>
                          {/* ⚠️ SOLO PRUEBAS */}
                          {esAdmin && <button className="btn-ghost !px-2 !py-1.5 text-xs text-coral-500" title="Eliminar" onClick={() => eliminar(p)}>🗑️</button>}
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
