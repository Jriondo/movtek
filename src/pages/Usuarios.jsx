import { useEffect, useMemo, useState } from 'react'
import { listUsuarios, saveUsuario, deleteUsuario, listPropietarios, nombrePropietario, nombreConductor, buscarPersonaPorDocumento, ROLES, rolLabel, registrarCambio, getUsuarioPorEmail, getUsuarioPorUsername, getPropietario, savePropietario, getConductor, saveConductor } from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import { tituloNombre } from '../lib/validar'

const VACIO = { id: null, rol: 'operativo', nombre: '', email: '', emailOrig: '', username: '', telefono: '', documento: '', propietario_id: '', conductor_id: '', empresa_id: '', estado: 'activo' }

// Roles de personas de la operación: su cédula los enlaza con sus fichas (propietario/conductor).
const ROLES_CON_CEDULA = ['propietario', 'conductor', 'mantenimiento', 'operativo', 'admin_empresa']
const CEDULA_OBLIGATORIA = ['propietario', 'conductor', 'mantenimiento']

export default function Usuarios() {
  const { empresa, empresas } = useEmpresa()
  const { esAdmin, rol, crearAccesoUsuario } = useAuth()
  // El superadministrador y el Administrador de empresa pueden gestionar usuarios.
  const puedeGestionar = esAdmin || rol === 'admin_empresa'
  const [usuarios, setUsuarios] = useState([])
  const [propietarios, setPropietarios] = useState([])
  const [form, setForm] = useState(VACIO)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState('')
  const [cedAviso, setCedAviso] = useState('')   // resultado de buscar la cédula en las fichas
  const [cedBusy, setCedBusy] = useState(false)

  // Movtek es el sistema: ahí se ven los superadministradores. Dentro de una empresa, sus usuarios.
  const esMovtek = !empresa || empresa.es_maestra || empresa.id === 'movtek'
  const editando = !!form.id
  const esProp = form.rol === 'propietario'
  const muestraCedula = ROLES_CON_CEDULA.includes(form.rol)
  const cedulaObligatoria = CEDULA_OBLIGATORIA.includes(form.rol)
  // Empresas a las que el superadministrador puede asignar un usuario (todas menos Movtek).
  const empresasAsignables = useMemo(() => (empresas || []).filter((e) => !(e.es_maestra || e.id === 'movtek')), [empresas])
  // En Movtek, un rol de empresa (admin_empresa, operativo, etc.) necesita elegir empresa.
  const necesitaEmpresa = esMovtek && form.rol !== 'admin'
  const empresaDestinoId = esMovtek ? (form.empresa_id || null) : empresa?.id

  async function cargar() {
    const todos = await listUsuarios().catch(() => [])
    // Cada empresa ve SOLO sus usuarios; Movtek (sistema) ve solo a los administradores.
    const propios = esMovtek
      ? todos.filter((u) => u.rol === 'admin' || !u.empresa_id)
      : todos.filter((u) => String(u.empresa_id) === String(empresa.id))
    setUsuarios(dedupPorCorreo(propios))
  }
  useEffect(() => { cargar(); setForm((f) => ({ ...VACIO, rol: esMovtek ? 'admin' : 'operativo' })) }, [empresa?.id])
  // Propietarios de la empresa destino (en Movtek depende de la empresa elegida en el formulario).
  useEffect(() => {
    if (!empresaDestinoId) { setPropietarios([]); return }
    listPropietarios({ empresaId: empresaDestinoId, estado: 'activo' }).then(setPropietarios).catch(() => setPropietarios([]))
  }, [empresaDestinoId])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Propietarios que ya tienen usuario (para marcarlos).
  const propConUsuario = useMemo(() => new Set(usuarios.filter((u) => u.propietario_id).map((u) => String(u.propietario_id))), [usuarios])

  // Busca la cédula en las fichas de Propietarios y Conductores de la empresa y la ENLAZA:
  // esta cédula es la llave que une al usuario con su ficha de propietario y/o de conductor.
  // Así, un mecánico que además es propietario o conductor obtiene también ese perfil.
  async function verificarCedula(doc) {
    const d = String(doc || '').trim()
    setCedAviso('')
    if (!d) { setForm((f) => ({ ...f, propietario_id: '', conductor_id: '' })); return { propietario: null, conductor: null } }
    if (!empresaDestinoId) { setCedAviso('sin-empresa'); return { propietario: null, conductor: null } }
    setCedBusy(true)
    const { conductor, propietario } = await buscarPersonaPorDocumento({ empresaId: empresaDestinoId, documento: d }).catch(() => ({ conductor: null, propietario: null }))
    setCedBusy(false)
    const ficha = propietario || conductor
    const upd = { propietario_id: propietario?.id || '', conductor_id: conductor?.id || '' }
    if (ficha) {
      upd.nombre = propietario ? nombrePropietario(propietario) : nombreConductor(conductor)
      const correo = (ficha.correo || '').trim()
      if (correo) upd.email = correo
    }
    setForm((f) => ({ ...f, ...upd }))
    const roles = []
    if (propietario) roles.push('propietario')
    if (conductor) roles.push('conductor')
    if (roles.length) setCedAviso('ok|' + roles.join(' y ') + '|' + (propietario ? nombrePropietario(propietario) : nombreConductor(conductor)))
    else setCedAviso('no-ficha')
    return { propietario, conductor }
  }
  // Al editar, si la cédula no está guardada pero sí la ficha de propietario, la rellena.
  useEffect(() => {
    if (!form.propietario_id || form.documento) return
    const p = propietarios.find((x) => String(x.id) === String(form.propietario_id))
    if (p?.documento) setForm((f) => (f.documento ? f : { ...f, documento: p.documento }))
  }, [form.propietario_id, form.documento, propietarios])

  function nuevo() { setForm({ ...VACIO, rol: esMovtek ? 'admin' : 'operativo' }); setMsg(''); setOk(''); setCedAviso('') }
  async function editar(u) {
    setForm({ id: u.id, rol: u.rol || 'operativo', nombre: u.nombre || '', email: u.email || '', emailOrig: u.email || '', username: u.username || '', telefono: u.telefono || '', documento: u.documento || '', propietario_id: u.propietario_id || '', conductor_id: u.conductor_id || '', empresa_id: u.empresa_id || '', estado: u.estado || 'activo' })
    setMsg(''); setOk(''); setCedAviso(''); window.scrollTo({ top: 0, behavior: 'smooth' })
    // Si esta ficha no tiene usuario pero la persona ya tiene uno (en otra empresa), lo mostramos.
    if (!u.username && u.email) {
      const todos = await listUsuarios().catch(() => [])
      const conUser = todos.find((x) => (x.email || '').toLowerCase() === (u.email || '').toLowerCase() && x.username)
      if (conUser) setForm((f) => (String(f.id) === String(u.id) ? { ...f, username: conUser.username } : f))
    }
  }

  async function guardar() {
    setMsg(''); setOk('')
    if (!form.nombre.trim() || !form.email.trim()) { setMsg('Completa el nombre y el correo.'); return }
    if (necesitaEmpresa && !form.empresa_id) { setMsg('Elige la empresa a la que pertenece este usuario.'); return }
    // Cédula: es la llave que enlaza al usuario con sus fichas (propietario y/o conductor).
    const doc = (form.documento || '').trim()
    let propietarioId = ''
    let conductorId = ''
    if (muestraCedula) {
      if (cedulaObligatoria && !doc) { setMsg('Escribe la cédula. Es la llave que enlaza al usuario con su ficha (propietario/conductor).'); return }
      if (doc) {
        // Se resuelve de nuevo aquí (por si no se verificó al salir del campo).
        const { propietario, conductor } = await buscarPersonaPorDocumento({ empresaId: empresaDestinoId, documento: doc }).catch(() => ({ propietario: null, conductor: null }))
        propietarioId = propietario?.id || ''
        conductorId = conductor?.id || ''
        if (esProp && !propietarioId) { setMsg('No hay un propietario con esa cédula en esta empresa. Créalo primero en el módulo Propietarios.'); return }
      }
    }
    // Un mismo correo PUEDE estar en varias empresas. Solo se bloquea si ya existe en ESTA empresa.
    const targetEmp = form.rol === 'admin' ? null : (esMovtek ? (form.empresa_id || null) : (empresa?.id || null))
    const emailN = form.email.trim().toLowerCase()
    const todos = await listUsuarios().catch(() => [])
    const dupMisma = todos.find((u) => String(u.id) !== String(form.id)
      && (u.email || '').trim().toLowerCase() === emailN
      && String(u.empresa_id || '') === String(targetEmp || ''))
    if (dupMisma) {
      setMsg(`Ya existe un usuario con el correo ${form.email.trim()} en esta empresa (${rolLabel(dupMisma.rol)}). Usa otro correo o edita el usuario existente.`); return
    }
    // Nombre de usuario: alias de login. Es único POR EMPRESA (no entre empresas distintas).
    // Puede repetirse en las fichas de la MISMA persona (mismo correo). Solo se bloquea si lo
    // tiene OTRA persona (correo distinto) DENTRO DE LA MISMA empresa.
    if (form.username && form.username.trim()) {
      const un = form.username.trim().toLowerCase()
      const yaUser = todos.find((u) => String(u.id) !== String(form.id)
        && (u.username || '').trim().toLowerCase() === un
        && (u.email || '').trim().toLowerCase() !== emailN
        && String(u.empresa_id || '') === String(targetEmp || ''))
      if (yaUser) {
        setMsg(`El nombre de usuario "${form.username.trim()}" ya está en uso en esta empresa${yaUser.nombre ? ` (${yaUser.nombre})` : ''}. Elige otro.`); return
      }
    }
    // Teléfono ya usado por otro usuario de la empresa.
    if (form.telefono && form.telefono.trim()) {
      const yaTel = usuarios.find((u) => String(u.id) !== String(form.id) && (u.telefono || '').trim() === form.telefono.trim())
      if (yaTel) { setMsg(`El teléfono ${form.telefono.trim()} ya lo tiene otro usuario (${yaTel.nombre || yaTel.email || ''}). Usa otro.`); return }
    }
    setBusy(true)
    try {
      // La empresa del usuario: la activa, o (desde Movtek) la elegida en el formulario.
      const payload = { ...form, empresa_id: esMovtek ? (form.empresa_id || null) : empresa.id }
      delete payload.emailOrig // campo solo del formulario, no existe en la base
      // Nombre de usuario: si se deja VACÍO al editar, se envía null para LIMPIARLO
      // (así se libera ese alias para otras plataformas). En un usuario nuevo no se envía.
      if (payload.username && payload.username.trim()) payload.username = payload.username.trim()
      else if (form.id) payload.username = null
      else delete payload.username
      if (!payload.telefono) delete payload.telefono // solo se envía si se usó (requiere la columna)
      // La cédula y los enlaces de ficha (resueltos por documento).
      payload.documento = doc || null
      payload.propietario_id = propietarioId || null
      payload.conductor_id = conductorId || null
      if (form.rol === 'admin') { payload.empresa_id = null; payload.documento = null; payload.propietario_id = null; payload.conductor_id = null }
      const esNuevo = !form.id
      const cambioCorreo = !esNuevo && form.emailOrig && payload.email.trim().toLowerCase() !== form.emailOrig.trim().toLowerCase()
      await saveUsuario(payload)
      // Sincroniza los datos básicos con la ficha del sistema (propietario o conductor vinculado):
      // si el correo o el teléfono se cambiaron aquí, también se actualizan en su ficha.
      try {
        const tel = (form.telefono || '').trim()
        const correo = (payload.email || '').trim()
        if (payload.propietario_id) {
          const p = await getPropietario(payload.propietario_id)
          if (p) {
            const upd = {}
            if (correo && correo.toLowerCase() !== (p.correo || '').trim().toLowerCase()) upd.correo = correo
            if (tel && tel !== (p.celular || '').trim()) upd.celular = tel
            if (Object.keys(upd).length) await savePropietario({ ...p, ...upd })
          }
        } else if (payload.conductor_id) {
          const c = await getConductor(payload.conductor_id)
          if (c) {
            const upd = {}
            if (correo && correo.toLowerCase() !== (c.correo || '').trim().toLowerCase()) upd.correo = correo
            if (tel && tel !== (c.celular || '').trim()) upd.celular = tel
            if (Object.keys(upd).length) await saveConductor({ ...c, ...upd })
          }
        }
      } catch { /* la sincronización con la ficha es un extra; no bloquea el guardado */ }
      // Al CREAR (o al CAMBIAR el correo), se envía la verificación para activar el acceso.
      if (esNuevo) {
        const res = await crearAccesoUsuario(payload.email)
        if (res?.demo) setOk('✅ Usuario creado. (En modo demo no se envían correos; con Supabase le llegará la verificación.)')
        else if (res?.ok) setOk(`✅ Usuario creado. Le enviamos un correo a ${payload.email} para verificar su cuenta y crear su contraseña.`)
        else setOk(`✅ Usuario creado, pero no se pudo enviar el correo (${res?.error || 'revisa Supabase'}). Puede usar “¿Olvidaste tu contraseña?” para activarlo.`)
      } else if (cambioCorreo) {
        const res = await crearAccesoUsuario(payload.email)
        if (res?.ok || res?.demo) setOk(`✅ Correo actualizado a ${payload.email}. Le enviamos una verificación para que active su acceso con el nuevo correo.`)
        else setOk(`✅ Correo actualizado, pero no se pudo enviar la verificación (${res?.error || 'revisa Supabase'}). El usuario puede usar “¿Olvidaste tu contraseña?” con el nuevo correo.`)
      } else {
        setOk('✅ Cambios guardados.')
      }
      nuevo(); await cargar()
    } catch (e) { setMsg('No se pudo guardar. ' + (e?.message || '')) } finally { setBusy(false) }
  }

  async function eliminar(u) {
    if (!window.confirm(`¿Eliminar el usuario ${u.nombre || u.email} de esta empresa?`)) return
    // Borra las filas con el mismo correo SOLO de ESTA empresa (no de las demás donde esté).
    const todos = await listUsuarios().catch(() => [])
    const mismos = todos.filter((x) => (x.email || '').toLowerCase() === (u.email || '').toLowerCase() && String(x.empresa_id || '') === String(u.empresa_id || ''))
    registrarCambio({ accion: 'eliminar', entidad: 'Usuario', descripcion: `${u.nombre || ''} (${u.email || ''})`, empresa_id: u.empresa_id })
    for (const x of (mismos.length ? mismos : [u])) { await deleteUsuario(x.id).catch(() => {}) }
    cargar()
  }

  // Activar / inactivar: un usuario inactivo NO puede ingresar a la aplicación.
  async function toggleEstado(u) {
    const activar = u.estado === 'inactivo'
    if (!window.confirm(activar
      ? `¿Activar a ${u.nombre || u.email}? Podrá volver a ingresar.`
      : `¿Inactivar a ${u.nombre || u.email}? No podrá ingresar a la aplicación hasta que lo actives de nuevo.`)) return
    try { await saveUsuario({ id: u.id, estado: activar ? 'activo' : 'inactivo' }); await cargar() }
    catch (e) { setMsg('No se pudo cambiar el estado. ' + (e?.message || '')) }
  }

  // Quita la duplicación: una fila por correo, conservando la de mayor rango (admin > operativo > propietario) y activa.
  async function limpiarDuplicados() {
    const todos = await listUsuarios().catch(() => [])
    const porCorreo = {}
    for (const u of todos) { const k = (u.email || '').toLowerCase(); (porCorreo[k] = porCorreo[k] || []).push(u) }
    let borrados = 0
    for (const k of Object.keys(porCorreo)) {
      const grupo = porCorreo[k]
      if (grupo.length < 2) continue
      const peso = (u) => (u.rol === 'admin' ? 3 : u.rol === 'operativo' ? 2 : 1) + (u.estado !== 'inactivo' ? 0.5 : 0)
      const ordenado = [...grupo].sort((a, b) => peso(b) - peso(a))
      for (const x of ordenado.slice(1)) { await deleteUsuario(x.id).catch(() => {}); borrados++ }
    }
    setMsg(borrados ? `✅ Se quitaron ${borrados} usuario(s) duplicado(s).` : 'No había usuarios duplicados.')
    cargar()
  }

  if (!puedeGestionar) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-ink">Acceso restringido</p>
        <p className="mt-1 text-sm text-ink-soft">Solo el administrador puede gestionar los usuarios.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">Usuarios y roles</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {esMovtek
            ? 'Estás en Movtek (sistema): aquí ves a los administradores. Para gestionar los usuarios de una empresa, ingresa a ella desde el módulo Empresas.'
            : <>Usuarios de <b>{empresa.nombre}</b>. Cada empresa tiene sus propios accesos.</>}
        </p>
      </div>

      {/* Crear / editar usuario */}
      <div className="card p-5 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-brand-500" />{editando ? '✎ Editar usuario' : '➕ Crear usuario'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rol">
            <select className="input" value={form.rol} onChange={(e) => set('rol', e.target.value)}>
              {ROLES.filter((r) => esMovtek ? (esAdmin || r.value === 'admin') : (r.value === 'admin' ? esAdmin : true)).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-ink-soft">{descripcionRol(form.rol)}</p>
          </Field>
          <Field label="Empresa">
            {necesitaEmpresa ? (
              <>
                <select className="input" value={form.empresa_id} onChange={(e) => set('empresa_id', e.target.value)}>
                  <option value="">Selecciona la empresa…</option>
                  {empresasAsignables.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                </select>
                <p className="mt-1 text-xs text-ink-soft">Elige a qué empresa pertenece este usuario.</p>
              </>
            ) : (
              <>
                <input className="input bg-cloud" value={form.rol === 'admin' ? 'Movtek (sistema)' : (esMovtek ? 'Movtek (sistema)' : empresa.nombre)} readOnly />
                <p className="mt-1 text-xs text-ink-soft">{form.rol === 'admin' ? 'El superadministrador gestiona todo el sistema.' : 'El usuario pertenece a esta empresa y solo trabaja dentro de ella.'}</p>
              </>
            )}
          </Field>
          {muestraCedula && (
            <Field label={`Cédula${cedulaObligatoria ? '' : ' (opcional)'}`}>
              <input className="input" value={form.documento}
                onChange={(e) => set('documento', e.target.value.replace(/[^0-9a-zA-Z.-]/g, ''))}
                onBlur={(e) => verificarCedula(e.target.value)}
                placeholder="Número de cédula" />
              {cedBusy && <p className="mt-1 text-xs text-ink-soft">Buscando en las fichas…</p>}
              {!cedBusy && cedAviso.startsWith('ok|') && (() => { const [, roles, nom] = cedAviso.split('|'); return (
                <p className="mt-1 text-xs font-semibold text-mint-600">✅ {nom} — se vincula como <b>{roles}</b>.</p>
              )})()}
              {!cedBusy && cedAviso === 'no-ficha' && (
                <p className={`mt-1 text-xs font-semibold ${esProp ? 'text-coral-500' : 'text-amber-600'}`}>
                  {esProp
                    ? <>⚠️ No hay un propietario con esa cédula en esta empresa. Créalo primero en el módulo <b>Propietarios</b>.</>
                    : <>Sin ficha de propietario ni conductor con esa cédula. Se guardará igual y se enlazará cuando exista.</>}
                </p>
              )}
              {!cedBusy && cedAviso === 'sin-empresa' && <p className="mt-1 text-xs font-semibold text-amber-600">Elige primero la empresa.</p>}
              {!cedBusy && !cedAviso && <p className="mt-1 text-xs text-ink-soft">Es la <b>llave</b> que enlaza al usuario con sus fichas de propietario y/o conductor.</p>}
            </Field>
          )}
          <Field label="Nombre y apellido"><input className="input" value={form.nombre} onChange={(e) => set('nombre', tituloNombre(e.target.value))} /></Field>
          <Field label="Correo (usuario de acceso)">
            <input type="email" className="input" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="correo@ejemplo.com" />
            {editando && form.email.trim().toLowerCase() !== (form.emailOrig || '').trim().toLowerCase() && (
              <p className="mt-1 text-xs text-amber-600">Cambiarás el correo de acceso. Le enviaremos una verificación al nuevo para que vuelva a activar su cuenta.</p>
            )}
          </Field>
          <Field label="Nombre de usuario (opcional)">
            <input className="input" value={form.username} onChange={(e) => set('username', e.target.value.replace(/[^a-zA-Z0-9._-]/g, ''))} />
            <p className="mt-1 text-xs text-ink-soft">Puede iniciar sesión con este nombre o con su correo. Sin espacios ni @.</p>
          </Field>
          <Field label="Teléfono">
            <input type="tel" className="input" value={form.telefono} onChange={(e) => set('telefono', e.target.value.replace(/[^0-9+]/g, ''))} placeholder="Ej. 3001234567" />
          </Field>
        </div>
        {ok && <p className="mt-3 rounded-xl bg-mint-500/15 px-4 py-2.5 text-sm font-medium text-mint-600">{ok}</p>}
        {msg && <p className="mt-3 rounded-xl bg-coral-400/15 px-4 py-2.5 text-sm font-medium text-coral-500">{msg}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" onClick={guardar} disabled={busy}>{busy ? 'Guardando…' : (editando ? '💾 Guardar cambios' : '💾 Crear usuario')}</button>
          {editando && <button className="btn-ghost" onClick={nuevo} disabled={busy}>Cancelar</button>}
        </div>
        <p className="mt-2 text-xs text-ink-faint">Al crear el usuario, le llega un correo de verificación para activar su cuenta y crear su propia contraseña.</p>
      </div>

      {/* Usuarios existentes */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-cloud-line px-4 py-3">
          <h2 className="font-display text-sm font-bold text-ink">{esMovtek ? 'Administradores' : `Usuarios de ${empresa.nombre}`} ({usuarios.length})</h2>
          <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={limpiarDuplicados}>🧹 Quitar duplicados</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-cloud-line text-left text-xs uppercase tracking-wide text-ink-faint">
              <th className="px-4 py-3 font-bold">Nombre</th><th className="px-4 py-3 font-bold">Correo</th><th className="px-4 py-3 font-bold">Rol</th><th className="px-4 py-3 font-bold">Estado</th><th className="px-4 py-3 font-bold"></th>
            </tr></thead>
            <tbody>
              {usuarios.map((u) => {
                const inactivo = u.estado === 'inactivo'
                return (
                <tr key={u.id} className="border-b border-cloud-line last:border-0 hover:bg-cloud/60">
                  <td className="px-4 py-3 font-semibold text-ink">{u.nombre || '—'}</td>
                  <td className="px-4 py-3 text-ink-soft">{u.email}</td>
                  <td className="px-4 py-3"><span className="pill bg-brand-50 text-brand-600">{u.rol === 'admin' ? 'Superadministrador' : rolLabel(u.rol)}</span></td>
                  <td className="px-4 py-3">
                    {inactivo
                      ? <span className="pill bg-coral-400/15 text-coral-600">● Inactivo</span>
                      : <span className="pill bg-mint-500/15 text-mint-600">● Activo</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      {puedeGestionar && (
                        <button className={`btn-ghost !px-3 !py-1.5 text-xs ${inactivo ? 'text-mint-600' : 'text-amber-600'}`} onClick={() => toggleEstado(u)}>
                          {inactivo ? '✓ Activar' : '⛔ Inactivar'}
                        </button>
                      )}
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => editar(u)}>✎ Editar</button>
                      {esAdmin && <button className="btn-ghost !px-2 !py-1.5 text-xs text-coral-500" onClick={() => eliminar(u)}>🗑️</button>}
                    </div>
                  </td>
                </tr>
              )})}
              {!usuarios.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-ink-soft">Aún no hay usuarios en esta empresa.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  )
}

// Una fila por correo (conserva la de mayor rango y activa).
function dedupPorCorreo(lista) {
  const peso = (u) => (u.rol === 'admin' ? 3 : u.rol === 'operativo' ? 2 : 1) + (u.estado !== 'inactivo' ? 0.5 : 0)
  const porCorreo = {}
  for (const u of lista) {
    const k = (u.email || u.id || '').toLowerCase()
    if (!porCorreo[k] || peso(u) > peso(porCorreo[k])) porCorreo[k] = u
  }
  return Object.values(porCorreo)
}

function descripcionRol(rol) {
  if (rol === 'admin') return 'Superadministrador del sistema (Movtek): acceso total a todas las empresas.'
  if (rol === 'admin_empresa') return 'Administrador de la empresa: gestiona toda su empresa, incluidos sus usuarios.'
  if (rol === 'operativo') return 'Crea y edita toda la información, pero no gestiona usuarios.'
  if (rol === 'mantenimiento') return 'Lleva el plan de mantenimiento: ve los vehículos y registra/consulta la información de mantenimientos.'
  if (rol === 'conductor') return 'Usa la app de preoperacional y rutas (no entra a la plataforma administrativa).'
  return 'Solo ve su vehículo y conductores, crea FUEC con sus vehículos y edita sus datos.'
}

function Field({ label, children }) {
  return <div><span className="label">{label}</span>{children}</div>
}
