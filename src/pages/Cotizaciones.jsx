import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { listCotizaciones, saveCotizacion, deleteCotizacion } from '../lib/db'

const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const soloDigitos = (s) => String(s ?? '').replace(/\D/g, '')
const milesCO = (s) => { const d = soloDigitos(s); return d ? Number(d).toLocaleString('es-CO') : '' }

// Campo de dinero: muestra "$ 300.000" mientras escribes y guarda solo el número.
function CampoPeso({ label, valor, onChange }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative mt-1">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-semibold text-ink-faint">$</span>
        <input className="input pl-7" inputMode="numeric" value={milesCO(valor)} placeholder="0" onChange={(e) => onChange(soloDigitos(e.target.value))} />
      </div>
    </label>
  )
}
const PERIODOS = [
  ['mensual', 'Mensual (/mes)'],
  ['anual', 'Anual (/año)'],
  ['unico', 'Pago único'],
  ['por_vehiculo', 'Por vehículo / mes'],
]
export const periodicidadLabel = (p) => ({ mensual: '/mes', anual: '/año', unico: 'pago único', por_vehiculo: 'por vehículo / mes' }[p] || '')

const INCLUYE_DEFECTO = [
  'FUEC electrónico con verificación por QR',
  'Preoperacionales desde el celular, con evidencias',
  'Flota, propietarios y ficha de mantenimiento',
  'Plan de rodamiento',
  'Reportes, historial y control de cobros',
  'Página y marca propias (subdominio, logo y colores)',
  'App para conductores instalable',
  'Soporte y actualizaciones',
].join('\n')

const VACIA = {
  dirigido_a: '', contacto: '', ciudad: '',
  valor: '', periodicidad: 'mensual', parametrizacion: '',
  incluye: INCLUYE_DEFECTO, notas: '', vigencia: '',
}

export default function Cotizaciones() {
  const { esAdmin, nombreUsuario, usernameUsuario } = useAuth()
  const [items, setItems] = useState([])
  const [cargando, setCargando] = useState(true)
  const [form, setForm] = useState(VACIA)
  const [editId, setEditId] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState('')

  async function cargar() {
    setCargando(true)
    setItems(await listCotizaciones().catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargar() }, [])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  function nueva() { setForm(VACIA); setEditId(null); setMsg('') }
  function editar(c) {
    setEditId(c.id)
    setForm({
      dirigido_a: c.dirigido_a || '', contacto: c.contacto || '', ciudad: c.ciudad || '',
      valor: c.valor ?? '', periodicidad: c.periodicidad || 'mensual', parametrizacion: c.parametrizacion ?? '',
      incluye: c.incluye || '', notas: c.notas || '', vigencia: c.vigencia || '',
    })
    setMsg(''); window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function guardar() {
    if (!form.dirigido_a.trim()) { setMsg('⚠️ Escribe a quién va dirigida la cotización.'); return }
    setGuardando(true); setMsg('')
    try {
      const payload = {
        ...form,
        valor: Number(form.valor) || 0,
        parametrizacion: Number(form.parametrizacion) || 0,
        vigencia: form.vigencia || null,
        creado_por: nombreUsuario || usernameUsuario || '',
      }
      if (editId) payload.id = editId
      await saveCotizacion(payload)
      await cargar()
      // Limpiamos el formulario de arriba para poder crear una nueva
      setForm(VACIA)
      setEditId(null)
      setMsg('✅ Cotización guardada. El formulario quedó listo para crear una nueva.')
    } catch (e) {
      const m = (e?.message || '') + ''
      if (/schema cache|could not find the table|does not exist/i.test(m)) {
        setMsg('⚠️ Falta crear la tabla de cotizaciones en la base de datos. Entra a Supabase → SQL Editor y corre una vez el archivo "_CORRER_EN_SUPABASE.sql"; luego vuelve a guardar.')
      } else setMsg('⚠️ No se pudo guardar: ' + m)
    }
    setGuardando(false)
  }

  async function eliminar(id) {
    if (!window.confirm('¿Eliminar esta cotización? No se podrá recuperar.')) return
    await deleteCotizacion(id).catch(() => {})
    if (editId === id) nueva()
    cargar()
  }

  if (!esAdmin) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-ink">Acceso restringido</p>
        <p className="mt-1 text-sm text-ink-soft">Solo el administrador de Movtek puede crear cotizaciones.</p>
      </div>
    )
  }

  const total = (Number(form.valor) || 0) + (Number(form.parametrizacion) || 0)

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">🧾 Cotizaciones</h1>
        <p className="mt-1 text-sm text-ink-soft">Arma una propuesta para una empresa: el valor de la plataforma, la parametrización (pago único) y qué incluye. Luego muéstrala o descárgala como brochure en PDF.</p>
      </div>

      {/* FORMULARIO */}
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink">{editId ? 'Editar cotización' : 'Nueva cotización'}</h2>
          {editId && <button className="btn-ghost text-sm" onClick={nueva}>+ Crear otra</button>}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Dirigida a (empresa o persona) *</span>
            <input className="input mt-1" value={form.dirigido_a} placeholder="Ej. Transportes El Sol S.A.S. — o: A quien interese" onChange={(e) => set('dirigido_a', e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Contacto (opcional)</span>
            <input className="input mt-1" value={form.contacto} placeholder="Nombre de la persona de contacto" onChange={(e) => set('contacto', e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Ciudad (opcional)</span>
            <input className="input mt-1" value={form.ciudad} placeholder="Bogotá, Colombia" onChange={(e) => set('ciudad', e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Válida hasta (opcional)</span>
            <input type="date" className="input mt-1" value={form.vigencia || ''} onChange={(e) => set('vigencia', e.target.value)} />
          </label>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <CampoPeso label="Valor de la plataforma" valor={form.valor} onChange={(v) => set('valor', v)} />
          <label className="block">
            <span className="label">Periodicidad</span>
            <select className="input mt-1" value={form.periodicidad} onChange={(e) => set('periodicidad', e.target.value)}>
              {PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <CampoPeso label="Parametrización (pago único)" valor={form.parametrizacion} onChange={(v) => set('parametrizacion', v)} />
        </div>

        <label className="mt-4 block">
          <span className="label">¿Qué incluye? (un ítem por línea)</span>
          <textarea className="input mt-1 min-h-[150px]" value={form.incluye} onChange={(e) => set('incluye', e.target.value)} />
        </label>

        <label className="mt-4 block">
          <span className="label">Notas / condiciones (opcional)</span>
          <textarea className="input mt-1 min-h-[80px]" value={form.notas} placeholder="Ej. Precios en pesos colombianos. No incluye IVA. Forma de pago…" onChange={(e) => set('notas', e.target.value)} />
        </label>

        <div className="mt-4 rounded-xl border border-cloud-line bg-cloud px-4 py-3 text-sm">
          <span className="text-ink-soft">Inversión para empezar (parametrización + primer período): </span>
          <b className="text-ink">{money(total)}</b>
        </div>

        {msg && <div className="mt-4 card p-3 text-sm text-ink">{msg}</div>}

        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : (editId ? 'Guardar cambios' : 'Guardar cotización')}</button>
          {editId && (
            <a className="btn-ghost" href={`/cotizacion/${editId}`} target="_blank" rel="noreferrer">👁️ Ver brochure / PDF</a>
          )}
        </div>
        {!editId && <p className="mt-2 text-xs text-ink-faint">💡 Guarda la cotización y luego aparece el botón para ver el brochure y descargarlo en PDF.</p>}
      </div>

      {/* LISTA */}
      <div className="card p-5">
        <h2 className="font-display text-lg font-bold text-ink">Cotizaciones guardadas</h2>
        {cargando ? (
          <p className="mt-3 text-ink-faint">Cargando…</p>
        ) : !items.length ? (
          <p className="mt-3 text-sm text-ink-soft">Aún no has creado cotizaciones.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2">
            {items.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cloud-line p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">{c.dirigido_a || '(sin destinatario)'}</p>
                  <p className="text-xs text-ink-soft">
                    {money(c.valor)} {periodicidadLabel(c.periodicidad)} · Parametrización {money(c.parametrizacion)}
                    {c.created_at ? ` · ${new Date(c.created_at).toLocaleDateString('es-CO')}` : ''}
                  </p>
                </div>
                <div className="flex flex-none flex-wrap gap-2">
                  <a className="btn-ghost text-sm" href={`/cotizacion/${c.id}`} target="_blank" rel="noreferrer">👁️ Ver / PDF</a>
                  <button className="btn-ghost text-sm" onClick={() => editar(c)}>Editar</button>
                  <button className="btn-ghost text-sm text-coral-500" onClick={() => eliminar(c.id)}>Eliminar</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
