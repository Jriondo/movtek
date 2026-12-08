import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getPropietario, savePropietario, buscarPersonaPorDocumento, datosComunes, listVehiculos, correoDuplicado } from '../lib/db'
import { errorAmigable } from '../lib/errorAmigable'
import { useEmpresa } from '../context/EmpresaContext'
import DocumentoAviso from '../components/DocumentoAviso'
import BuscarAgregar from '../components/BuscarAgregar'
import { faltantes, mensajeFaltantes, tituloNombre } from '../lib/validar'
import { aMayus } from '../lib/mayus'

const VACIO = {
  tipo_identificacion: '', documento: '', tipo_persona: 'natural', compania: '',
  nombres: '', segundo_nombre: '', apellidos: '', segundo_apellido: '', celular: '', correo: '',
  tipo_direccion: 'catastral', direccion: '', estado: 'activo',
  vehiculos_vinculados: [],
  via_tipo: 'Calle', via_num: '', placa1: '', placa2: '', complemento: '',
}

const TIPOS_ID = ['Cédula', 'Cédula de extranjería', 'Pasaporte', 'PPT (Permiso por Protección Temporal)', 'RUC', 'NIT']
const TIPOS_VIA = ['Calle', 'Carrera', 'Avenida', 'Diagonal', 'Transversal', 'Km']

const componerDireccion = (f) => {
  const base = `${f.via_tipo || 'Calle'} ${f.via_num || ''} # ${f.placa1 || ''} - ${f.placa2 || ''}`.replace(/\s+/g, ' ').trim()
  return f.complemento ? `${base}, ${f.complemento}` : base
}

export default function PropietarioForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const [form, setForm] = useState(VACIO)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [dup, setDup] = useState(null)
  const [prefill, setPrefill] = useState(null)
  const [aviso, setAviso] = useState('')
  const [vehiculos, setVehiculos] = useState([])
  const [selVeh, setSelVeh] = useState('')
  const editando = Boolean(id)

  useEffect(() => {
    listVehiculos({ empresaId: empresa?.id }).then(setVehiculos).catch(() => {})
  }, [empresa?.id])

  useEffect(() => {
    if (!id) return
    getPropietario(id).then((p) => { if (p) setForm({ ...VACIO, ...p, vehiculos_vinculados: p.vehiculos_vinculados || [] }) })
  }, [id])

  // Vinculación AUTOMÁTICA: trae los vehículos que tengan a este propietario asignado.
  useEffect(() => {
    if (!form.id || !vehiculos.length) return
    const auto = vehiculos.filter((v) => String(v.propietario_id) === String(form.id))
    if (!auto.length) return
    setForm((f) => {
      const ya = new Set((f.vehiculos_vinculados || []).map((x) => String(x.id)))
      const nuevos = auto.filter((v) => !ya.has(String(v.id)))
        .map((v) => ({ id: v.id, placa: v.placa, marca: v.marca, linea: v.linea }))
      return nuevos.length ? { ...f, vehiculos_vinculados: [...(f.vehiculos_vinculados || []), ...nuevos] } : f
    })
  }, [vehiculos, form.id])

  // ¿El vehículo pertenece a este propietario por su ficha? (vinculación automática)
  const esAuto = (vehId) => vehiculos.some((v) => String(v.id) === String(vehId) && String(v.propietario_id) === String(form.id))

  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: aMayus(campo, valor) }))
  const esJuridica = form.tipo_persona === 'juridica'

  async function verificarDocumento() {
    setDup(null); setPrefill(null)
    if (!form.documento?.trim()) return
    const { conductor, propietario } = await buscarPersonaPorDocumento({ empresaId: empresa?.id, documento: form.documento })
    if (propietario && String(propietario.id) !== String(form.id)) setDup(propietario)
    else if (conductor) setPrefill(conductor)
  }
  function usarDatos() {
    setForm((f) => ({ ...f, ...datosComunes(prefill) }))
    setAviso('Datos copiados del conductor.')
    setPrefill(null)
  }

  function agregarVehiculo() {
    const v = vehiculos.find((x) => String(x.id) === String(selVeh))
    if (!v || form.vehiculos_vinculados.some((x) => x.id === v.id)) return
    set('vehiculos_vinculados', [...form.vehiculos_vinculados, { id: v.id, placa: v.placa, marca: v.marca, linea: v.linea }])
    setSelVeh('')
  }
  function quitarVehiculo(i) { set('vehiculos_vinculados', form.vehiculos_vinculados.filter((_, idx) => idx !== i)) }

  async function grabar() {
    const req = [['tipo_identificacion', 'Tipo de identificación'], ['documento', 'Documento']]
    if (esJuridica) req.push(['compania', 'Compañía'])
    else req.push(['nombres', 'Primer nombre'], ['apellidos', 'Primer apellido'])
    req.push(['celular', 'Celular'], ['correo', 'Correo electrónico'])
    const falt = faltantes(form, req)
    // Dirección obligatoria (compuesta o tradicional). La vinculación de vehículos NO es obligatoria.
    if (form.tipo_direccion === 'catastral') { if (!String(form.via_num || '').trim() || !String(form.placa1 || '').trim()) falt.push('Dirección') }
    else if (!String(form.direccion || '').trim()) falt.push('Dirección')
    if (falt.length) { setMsg(mensajeFaltantes(falt)); return }
    // Correo único entre propietarios.
    if (form.correo && form.correo.trim()) {
      const rep = await correoDuplicado({ tabla: 'propietarios', empresaId: empresa?.id, correo: form.correo, exceptId: form.id }).catch(() => null)
      if (rep) { setMsg(`El correo ${form.correo.trim()} ya lo tiene otro propietario (${rep.nombres || rep.compania || rep.documento || ''}). Usa otro.`); return }
    }
    if (editando && !window.confirm('¿Estás seguro de guardar los cambios?')) return
    setBusy(true); setMsg('')
    try {
      if (!form.id) {
        const { propietario } = await buscarPersonaPorDocumento({ empresaId: empresa?.id, documento: form.documento })
        if (propietario) { setDup(propietario); setMsg('Ya existe un propietario con ese documento. Edita el registro existente.'); setBusy(false); return }
      }
      const payload = { ...form }
      if (!payload.id && empresa?.id) payload.empresa_id = empresa.id
      if (payload.tipo_direccion === 'catastral' && (payload.via_num || payload.placa1 || payload.placa2 || payload.complemento)) {
        payload.direccion = componerDireccion(payload)
      }
      ;['via_tipo', 'via_num', 'placa1', 'placa2', 'complemento'].forEach((k) => delete payload[k])
      await savePropietario(payload)
      navigate('/propietarios')
    } catch (e) {
      setMsg(errorAmigable(e, form))
      setBusy(false)
    }
  }

  function limpiar() { setForm(editando ? { ...VACIO, id: form.id } : VACIO); setMsg(''); setAviso('') }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={() => navigate('/propietarios')} className="text-sm font-semibold text-brand-500 hover:underline">← Propietarios</button>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-ink">{editando ? 'Editar propietario' : 'Nuevo propietario'}</h1>
      </div>

      <DocumentoAviso
        dup={dup} dupLabel="propietario" onEditarDup={() => navigate(`/propietarios/${dup.id}`)}
        prefill={prefill} prefillLabel="conductor" onUsar={usarDatos} aviso={aviso}
      />

      <div className="card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de identificación"><Select value={form.tipo_identificacion} onChange={(v) => set('tipo_identificacion', v)} options={TIPOS_ID} /></Field>
          <Field label="Documento"><input className="input" value={form.documento} onChange={(e) => set('documento', e.target.value.replace(/\s/g, ''))} onBlur={verificarDocumento} /></Field>

          <div className="sm:col-span-2 flex flex-wrap gap-5">
            <Radio label="Persona natural" checked={!esJuridica} onChange={() => set('tipo_persona', 'natural')} />
            <Radio label="Persona jurídica" checked={esJuridica} onChange={() => set('tipo_persona', 'juridica')} />
          </div>
          {esJuridica && (
            <Field label="Compañía" className="sm:col-span-2"><input className="input" value={form.compania} onChange={(e) => set('compania', e.target.value)} /></Field>
          )}
          {!esJuridica && <>
            <Field label="Primer nombre"><input className="input" value={form.nombres} onChange={(e) => set('nombres', tituloNombre(e.target.value))} /></Field>
            <Field label="Segundo nombre (opcional)"><input className="input" value={form.segundo_nombre} onChange={(e) => set('segundo_nombre', tituloNombre(e.target.value))} /></Field>
            <Field label="Primer apellido"><input className="input" value={form.apellidos} onChange={(e) => set('apellidos', tituloNombre(e.target.value))} /></Field>
            <Field label="Segundo apellido (opcional)"><input className="input" value={form.segundo_apellido} onChange={(e) => set('segundo_apellido', tituloNombre(e.target.value))} /></Field>
          </>}
          <Field label="Celular"><input className="input" value={form.celular} onChange={(e) => set('celular', e.target.value.replace(/\s/g, ''))} /></Field>
          <Field label="Correo electrónico"><input type="email" className="input" value={form.correo} onChange={(e) => set('correo', e.target.value)} /></Field>

          {/* Dirección */}
          <div className="sm:col-span-2 border-t border-cloud-line pt-4">
            <div className="flex flex-wrap gap-5">
              <Radio label="Nomenclatura catastral" checked={form.tipo_direccion === 'catastral'} onChange={() => set('tipo_direccion', 'catastral')} />
              <Radio label="Tradicional" checked={form.tipo_direccion === 'tradicional'} onChange={() => set('tipo_direccion', 'tradicional')} />
            </div>
            {form.tipo_direccion === 'catastral' ? (
              <div className="mt-3 flex flex-col gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <span className="label">Vía</span>
                    <select className="input w-32" value={form.via_tipo} onChange={(e) => set('via_tipo', e.target.value)}>
                      {TIPOS_VIA.map((v) => <option key={v}>{v}</option>)}
                    </select>
                  </div>
                  <input className="input w-20" value={form.via_num} onChange={(e) => set('via_num', e.target.value)} placeholder="9" aria-label="Número de vía" />
                  <span className="pb-2.5 font-bold text-ink-faint">#</span>
                  <input className="input w-20" value={form.placa1} onChange={(e) => set('placa1', e.target.value)} placeholder="34" aria-label="Placa 1" />
                  <span className="pb-2.5 font-bold text-ink-faint">-</span>
                  <input className="input w-20" value={form.placa2} onChange={(e) => set('placa2', e.target.value)} placeholder="56" aria-label="Placa 2" />
                </div>
                <input className="input" value={form.complemento} onChange={(e) => set('complemento', e.target.value)} placeholder="Complemento (ej. Torre 1 Apto 101)" />
                <p className="text-xs text-ink-soft">Vista previa: <span className="font-semibold text-ink">{componerDireccion(form) || '—'}</span></p>
              </div>
            ) : (
              <div className="mt-3">
                <span className="label">Dirección</span>
                <input className="input" value={form.direccion} onChange={(e) => set('direccion', e.target.value)} placeholder="Incluye barrio y ciudad" />
              </div>
            )}
          </div>

          {/* Estado */}
          <Field label="Estado" className="sm:col-span-2">
            <div className="flex gap-5 pt-1.5">
              <Radio label="Activo" checked={form.estado === 'activo'} onChange={() => set('estado', 'activo')} />
              <Radio label="Inactivo" checked={form.estado === 'inactivo'} onChange={() => set('estado', 'inactivo')} />
            </div>
          </Field>
        </div>
      </div>

      {/* Vinculación de vehículos */}
      <div className="card p-5 sm:p-6">
        <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-ink-faint">🔗 Vinculación de vehículos</h2>
        <BuscarAgregar
          items={vehiculos.filter((v) => !form.vehiculos_vinculados.some((x) => x.id === v.id))}
          label={(v) => `${v.placa} · ${v.marca} ${v.linea}`}
          texto={(v) => `${v.placa} ${v.marca} ${v.linea}`}
          onAdd={(v) => set('vehiculos_vinculados', [...form.vehiculos_vinculados, { id: v.id, placa: v.placa, marca: v.marca, linea: v.linea }])}
          placeholder="Busca el vehículo por placa…"
        />
        {form.vehiculos_vinculados.length > 0 ? (
          <ul className="mt-3 flex flex-col gap-1">
            {form.vehiculos_vinculados.map((v, i) => {
              const auto = esAuto(v.id)
              return (
                <li key={i} className="flex items-center justify-between rounded-lg bg-cloud px-3 py-2 text-sm">
                  <span className="font-semibold text-ink">
                    {v.placa} · {v.marca} {v.linea}
                    {auto && <span className="ml-2 rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-brand-600">Automático</span>}
                  </span>
                  {auto
                    ? <span className="text-[10px] text-ink-faint">asignado en el vehículo</span>
                    : <button onClick={() => quitarVehiculo(i)} className="text-ink-faint hover:text-coral-500">✕</button>}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-ink-soft">Los vehículos que asignes a este propietario aparecerán aquí automáticamente. También puedes agregar otros manualmente.</p>
        )}
      </div>

      {msg && <p className="rounded-xl bg-coral-400/15 px-4 py-2.5 text-sm font-medium text-coral-500">{msg}</p>}

      <div className="flex flex-wrap justify-center gap-2">
        <button className="btn-primary" onClick={grabar} disabled={busy}>{busy ? 'Grabando…' : '💾 Grabar'}</button>
        <button className="btn-ghost" onClick={limpiar} disabled={busy}>Limpiar</button>
        <button className="btn-ghost" onClick={() => navigate('/propietarios')} disabled={busy}>Retornar</button>
      </div>
    </div>
  )
}

function Field({ label, children, className = '' }) {
  return <div className={className}><span className="label">{label}</span>{children}</div>
}
function Select({ value, onChange, options }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Seleccione…</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  )
}
function Radio({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
      <input type="radio" className="h-4 w-4 accent-brand-500" checked={checked} onChange={onChange} />
      {label}
    </label>
  )
}
