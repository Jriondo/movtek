import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { listEmpresas, listAvisosGestion, saveAviso, deleteAviso } from '../lib/db'

const PUBLICOS = [
  ['todos', 'Todos'],
  ['oficina', 'Administrativos y operativo'],
  ['conductores', 'Conductores'],
  ['propietarios', 'Propietarios'],
  ['mantenimiento', 'Mantenimiento'],
]
const etiquetaPublico = (p) => (PUBLICOS.find(([k]) => k === p)?.[1]) || 'Todos'
const VACIO = { titulo: '', cuerpo: '', enlace: '', publico: 'todos', nivel: 'normal', hasta: '', hasta_hora: '', empresa_id: '' }

export default function Avisos() {
  const { esAdmin, esOperativo, rol, empresaIdUsuario, nombreUsuario } = useAuth()
  const { empresa } = useEmpresa() || {}
  const puedeEntrar = esAdmin || rol === 'admin_empresa' || esOperativo
  const miEmpresa = empresaIdUsuario || empresa?.id || null

  const [empresas, setEmpresas] = useState([])
  const [lista, setLista] = useState([])
  const [cargando, setCargando] = useState(true)
  const [form, setForm] = useState(VACIO)
  const [editId, setEditId] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState('')

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function cargar() {
    setCargando(true)
    setLista(await listAvisosGestion({ empresaId: miEmpresa, esAdmin }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => {
    if (esAdmin) listEmpresas().then((e) => setEmpresas((e || []).filter((x) => !(x.es_maestra || x.id === 'movtek' || (x.nombre || '').toLowerCase() === 'movtek')))).catch(() => {})
    cargar()
  }, [])

  function nuevo() { setEditId(null); setForm(VACIO); setMsg('') }
  function editar(a) {
    setEditId(a.id)
    setForm({ titulo: a.titulo || '', cuerpo: a.cuerpo || '', enlace: a.enlace || '', publico: a.publico || 'todos', nivel: a.nivel || 'normal', hasta: a.hasta || '', hasta_hora: a.hasta_hora || '', empresa_id: a.empresa_id || '' })
    setMsg('')
    window.scrollTo?.({ top: 0, behavior: 'smooth' })
  }

  async function guardar() {
    if (!form.titulo.trim()) { setMsg('⚠️ Escribe un título para el aviso.'); return }
    setGuardando(true); setMsg('')
    // El superadmin puede elegir empresa o dejar "todas"; los demás, solo SU empresa.
    const empresa_id = esAdmin ? (form.empresa_id || null) : (miEmpresa || null)
    try {
      await saveAviso({ ...form, id: editId || undefined, empresa_id, creado_por: nombreUsuario || '' })
      setMsg('✅ Aviso guardado. Ya se muestra a los usuarios.')
      nuevo(); cargar()
    } catch (e) { setMsg('⚠️ No se pudo guardar: ' + (e?.message || e)) }
    setGuardando(false)
  }

  async function quitar(id) {
    if (!window.confirm('¿Quitar este aviso? Dejará de mostrarse.')) return
    await deleteAviso(id).catch(() => {})
    if (editId === id) nuevo()
    cargar()
  }

  const hoy = new Date().toISOString().slice(0, 10)
  const nombreEmpresa = (id) => (empresas.find((e) => String(e.id) === String(id))?.nombre) || (id ? 'Una empresa' : 'Todas las empresas')

  if (!puedeEntrar) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-ink">Acceso restringido</p>
        <p className="mt-1 text-sm text-ink-soft">Solo el administrador y el operativo pueden crear avisos.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">📣 Avisos</h1>
        <p className="mt-1 text-sm text-ink-soft">Envía un mensaje que aparece a los usuarios dentro de la plataforma y la app (por ejemplo, una capacitación), hasta la fecha que indiques.</p>
      </div>

      {/* Formulario */}
      <div className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-lg font-bold text-ink">{editId ? 'Editar aviso' : 'Nuevo aviso'}</h2>

        <label className="block">
          <span className="label">Título</span>
          <input className="input mt-1" value={form.titulo} onChange={(e) => set('titulo', e.target.value)} placeholder="Ej. Capacitación obligatoria" />
        </label>
        <label className="block">
          <span className="label">Mensaje</span>
          <textarea className="input mt-1 min-h-[90px]" value={form.cuerpo} onChange={(e) => set('cuerpo', e.target.value)} placeholder="Ej. El martes 15 de dic a las 9:00 a. m. por videollamada. Asistencia obligatoria." />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">¿A quién se le muestra?</span>
            <select className="input mt-1" value={form.publico} onChange={(e) => set('publico', e.target.value)}>
              {PUBLICOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">Mostrar hasta (fecha)</span>
            <div className="mt-1 flex gap-2">
              <input type="date" className="input flex-1" min={hoy} value={form.hasta} onChange={(e) => set('hasta', e.target.value)} />
              <input type="time" className="input w-32" value={form.hasta_hora} disabled={!form.hasta} onChange={(e) => set('hasta_hora', e.target.value)} title="Hora de fin (opcional)" />
            </div>
            <span className="mt-1 block text-xs text-ink-faint">Si dejas la fecha vacía, no vence hasta que lo quites. La hora es opcional: sin hora, dura hasta el final del día.</span>
          </label>
          <label className="block">
            <span className="label">Enlace (opcional)</span>
            <input className="input mt-1" value={form.enlace} onChange={(e) => set('enlace', e.target.value)} placeholder="https://… (por ej. el link de la reunión)" />
          </label>
          {esAdmin && (
            <label className="block sm:col-span-2">
              <span className="label">¿Para qué empresa?</span>
              <select className="input mt-1" value={form.empresa_id} onChange={(e) => set('empresa_id', e.target.value)}>
                <option value="">Todas las empresas</option>
                {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </label>
          )}
        </div>

        {msg && <p className="text-sm text-ink">{msg}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : (editId ? 'Guardar cambios' : 'Publicar aviso')}</button>
          {editId && <button className="btn-ghost" onClick={nuevo}>Cancelar</button>}
        </div>
      </div>

      {/* Lista */}
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold text-ink">Avisos creados</h2>
        {cargando ? (
          <p className="text-ink-faint">Cargando…</p>
        ) : !lista.length ? (
          <div className="card p-6 text-sm text-ink-soft">Todavía no hay avisos.</div>
        ) : (
          lista.map((a) => {
            const vencido = a.hasta && String(a.hasta) < hoy
            return (
              <div key={a.id} className="card flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${a.nivel === 'urgente' ? 'bg-coral-100 text-coral-600' : 'bg-brand-50 text-brand-600'}`}>{a.nivel === 'urgente' ? 'Urgente' : 'Normal'}</span>
                    <span className="font-bold text-ink">{a.titulo}</span>
                    {vencido && <span className="rounded-full bg-cloud px-2 py-0.5 text-xs font-semibold text-ink-faint">Vencido</span>}
                  </div>
                  {a.cuerpo && <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{a.cuerpo}</p>}
                  <p className="mt-1 text-xs text-ink-faint">
                    Para: {etiquetaPublico(a.publico)}
                    {esAdmin && ` · ${nombreEmpresa(a.empresa_id)}`}
                    {a.hasta ? ` · hasta ${a.hasta}` : ' · sin vencimiento'}
                  </p>
                </div>
                <div className="flex flex-none gap-2">
                  <button className="btn-ghost text-sm" onClick={() => editar(a)}>Editar</button>
                  <button className="btn-ghost text-sm text-coral-500" onClick={() => quitar(a.id)}>Quitar</button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
