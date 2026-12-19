import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getCliente, saveCliente, contarFuecCliente, listVehiculos, listClientes } from '../lib/db'
import { errorAmigable } from '../lib/errorAmigable'
import { TIPOS_CONTRATO } from '../lib/tiposContrato'
import { useEmpresa } from '../context/EmpresaContext'
import { faltantes, mensajeFaltantes } from '../lib/validar'
import { aMayus } from '../lib/mayus'

const VACIO = {
  tipo_persona: 'natural', compania: '', tipo_identificacion: '', documento: '',
  nombres: '', apellidos: '', telefono_casa: '', telefono_oficina: '', celular: '', estado: 'activo',
  contrato_maestro_nro: '', contrato_hijo_nro: '', asignar_objeto: false, objeto_contrato: '',
  doc_responsable: '', nombre_responsable: '', telefono_responsable: '',
  tipo_direccion: 'catastral', direccion: '',
  // Contrato con fechas: 'si' despliega fecha inicial y final (sirve de recordatorio en el FUEC).
  tiene_contrato: 'no', contrato_fecha_inicio: '', contrato_fecha_fin: '',
  // Rutas automáticas del plan de rodamiento (generadas desde los FUEC de este cliente).
  rodamiento_auto: false, dias_operacion: [1, 2, 3, 4, 5], trabaja_festivos: false,
  // Vehículos asociados: 'todos' (todo el parque) o 'seleccion' (solo los marcados).
  vehiculos_scope: 'todos', vehiculos_ids: [],
  // Campos auxiliares para construir la dirección (no se guardan):
  via_tipo: 'Calle', via_num: '', placa1: '', placa2: '', complemento: '',
}

const TIPOS_ID = ['Cédula', 'RUC', 'Pasaporte', 'Cédula de extranjería', 'PPT (Permiso por Protección Temporal)', 'NIT']
const TIPOS_VIA = ['Calle', 'Carrera', 'Avenida', 'Diagonal', 'Transversal', 'Km']
const TABS = ['Datos básicos', 'Datos contrato', 'Datos responsable']

function componerDireccion(f) {
  const base = `${f.via_tipo || 'Calle'} ${f.via_num || ''} # ${f.placa1 || ''} - ${f.placa2 || ''}`
    .replace(/\s+/g, ' ').trim()
  return f.complemento ? `${base}, ${f.complemento}` : base
}

export default function ClienteForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const [tab, setTab] = useState(0)
  const [form, setForm] = useState(VACIO)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [fuecCount, setFuecCount] = useState(0)
  const [vehiculos, setVehiculos] = useState([])
  const [vehBusca, setVehBusca] = useState('')
  // Cliente ya existente con el mismo documento/NIT (para avisar que está duplicado).
  const [dup, setDup] = useState(null)
  const editando = Boolean(id)

  // Nombre legible de un cliente (para el aviso de duplicado).
  const nombreDe = (c) => (c?.compania || `${c?.nombres || ''} ${c?.apellidos || ''}`).trim() || 'Sin nombre'

  // Vehículos en orden alfabético por placa y filtrados por lo que se escribe.
  const vehiculosMostrar = useMemo(() => {
    const q = vehBusca.trim().toUpperCase().replace(/[\s-]/g, '')
    const orden = [...vehiculos].sort((a, b) =>
      String(a.placa || '').localeCompare(String(b.placa || ''), 'es', { sensitivity: 'base', numeric: true }))
    if (!q) return orden
    return orden.filter((v) => String(v.placa || '').toUpperCase().replace(/[\s-]/g, '').includes(q))
  }, [vehiculos, vehBusca])

  useEffect(() => {
    if (!id) return
    getCliente(id).then((c) => {
      if (c) setForm({ ...VACIO, ...c, vehiculos_ids: Array.isArray(c.vehiculos_ids) ? c.vehiculos_ids : [], vehiculos_scope: c.vehiculos_scope || 'todos', tiene_contrato: c.tiene_contrato === 'si' ? 'si' : 'no', dias_operacion: Array.isArray(c.dias_operacion) ? c.dias_operacion : (VACIO.dias_operacion) })
    })
    contarFuecCliente(id).then(setFuecCount).catch(() => setFuecCount(0))
  }, [id])

  // Lista de vehículos de la empresa (para asociarlos al cliente maestro).
  useEffect(() => {
    listVehiculos({ empresaId: empresa?.id }).then((vs) => setVehiculos(vs.filter((v) => v.estado !== 'inactivo'))).catch(() => {})
  }, [empresa?.id])

  // Avisa si ya hay otro cliente maestro con el mismo documento/NIT (búsqueda con pequeño retraso).
  useEffect(() => {
    const doc = (form.documento || '').replace(/\s/g, '')
    if (!doc) { setDup(null); return }
    let cancelado = false
    const norm = (s) => String(s || '').replace(/\s/g, '').toLowerCase()
    const t = setTimeout(async () => {
      try {
        const rows = await listClientes({ empresaId: empresa?.id, documento: doc })
        const hit = rows.find((r) => norm(r.documento) === norm(doc) && String(r.id) !== String(id || ''))
        if (!cancelado) setDup(hit || null)
      } catch { if (!cancelado) setDup(null) }
    }, 400)
    return () => { cancelado = true; clearTimeout(t) }
  }, [form.documento, empresa?.id, id])

  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: aMayus(campo, valor) }))

  // Marca/desmarca un vehículo en la lista de asociados.
  const toggleVehiculo = (vid) => setForm((f) => {
    const ids = new Set((f.vehiculos_ids || []).map(String))
    if (ids.has(String(vid))) ids.delete(String(vid)); else ids.add(String(vid))
    return { ...f, vehiculos_ids: [...ids] }
  })

  // Al elegir un tipo de contrato, coloca su objeto automáticamente.
  function aplicarTipoContrato(label) {
    const t = TIPOS_CONTRATO.find((x) => x.label === label)
    setForm((f) => ({
      ...f,
      tipo_contrato: label,
      objeto_contrato: t && t.objeto ? t.objeto : f.objeto_contrato,
    }))
  }

  async function grabar() {
    // El contrato "GRUPO ESPECÍFICO DE PERSONAS O PARTICULARES" es un comodín para
    // particulares/ocasionales: no exige ningún dato (puede quedar vacío).
    const esParticular = form.es_grupo_especifico
      || (form.compania || '').toUpperCase().includes('GRUPO ESPECÍFICO DE PERSONAS O PARTICULARES')
    const req = esParticular
      ? []
      : [['tipo_identificacion', 'Tipo de identificación'], ['documento', 'Documento'],
         esJuridica ? ['compania', 'Compañía'] : ['nombres', 'Nombres']]
    const falt = faltantes(form, req)
    if (falt.length) { setTab(0); setMsg(mensajeFaltantes(falt)); return }
    // No permitir dos clientes con el mismo documento/NIT.
    if (dup) {
      setTab(0)
      setMsg(`⚠️ Ya existe un cliente maestro con el documento ${form.documento}: “${nombreDe(dup)}”. No se puede crear otro con el mismo número.`)
      return
    }
    if (editando && !window.confirm('¿Estás seguro de guardar los cambios?')) return
    setBusy(true); setMsg('')
    try {
      const payload = { ...form }
      if (!payload.id && empresa?.id) payload.empresa_id = empresa.id
      // Vehículos asociados: si es "todo el parque", no se guarda lista individual.
      if (payload.vehiculos_scope === 'todos') payload.vehiculos_ids = []
      else payload.vehiculos_ids = Array.isArray(payload.vehiculos_ids) ? payload.vehiculos_ids : []
      // Contrato: si no tiene, se limpian las fechas.
      if (payload.tiene_contrato !== 'si') { payload.contrato_fecha_inicio = ''; payload.contrato_fecha_fin = '' }
      if (payload.tipo_direccion === 'catastral' &&
          (payload.via_num || payload.placa1 || payload.placa2 || payload.complemento)) {
        payload.direccion = componerDireccion(payload)
      }
      // Quitar campos auxiliares antes de guardar.
      ;['via_tipo', 'via_num', 'placa1', 'placa2', 'complemento'].forEach((k) => delete payload[k])
      await saveCliente(payload)
      navigate('/clientes')
    } catch (e) {
      setMsg(errorAmigable(e, form))
      setBusy(false)
    }
  }

  function limpiar() {
    setForm(editando ? { ...VACIO, id: form.id, contrato_maestro_nro: form.contrato_maestro_nro, contrato_hijo_nro: form.contrato_hijo_nro } : VACIO)
    setMsg('')
  }

  const esJuridica = form.tipo_persona === 'juridica'

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={() => navigate('/clientes')} className="text-sm font-semibold text-brand-500 hover:underline">← Clientes maestros</button>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-ink">{editando ? 'Editar cliente maestro' : 'Nuevo cliente maestro'}</h1>
      </div>

      {/* Pestañas */}
      <div className="flex gap-1 rounded-xl bg-cloud p-1">
        {TABS.map((t, i) => (
          <button key={t} onClick={() => setTab(i)}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold transition ${tab === i ? 'bg-white text-brand-600 shadow-card' : 'text-ink-soft hover:text-ink'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="card p-5 sm:p-6">
        {/* ---------- DATOS BÁSICOS ---------- */}
        {tab === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2 flex flex-wrap gap-5">
              <Radio label="Persona natural" checked={!esJuridica} onChange={() => set('tipo_persona', 'natural')} />
              <Radio label="Persona jurídica" checked={esJuridica} onChange={() => set('tipo_persona', 'juridica')} />
            </div>
            {esJuridica && (
              <Field label="Compañía" className="sm:col-span-2">
                <input className="input" value={form.compania} onChange={(e) => set('compania', e.target.value)} />
              </Field>
            )}
            <Field label="Tipo de identificación">
              <select className="input" value={form.tipo_identificacion} onChange={(e) => set('tipo_identificacion', e.target.value)}>
                <option value="">Seleccione…</option>
                {TIPOS_ID.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Documento">
              <input className={`input ${dup ? 'ring-2 ring-coral-400' : ''}`} value={form.documento} onChange={(e) => set('documento', e.target.value.replace(/\s/g, ''))} />
              {dup && (
                <p className="mt-1.5 rounded-lg bg-coral-400/15 px-3 py-2 text-xs font-semibold text-coral-500">
                  ⚠️ Ya existe un cliente con este documento: “{nombreDe(dup)}”
                  {dup.contrato_maestro_nro ? ` (contrato maestro N° ${dup.contrato_maestro_nro})` : ''}.
                </p>
              )}
            </Field>
            {!esJuridica && <>
              <Field label="Nombres">
                <input className="input" value={form.nombres} onChange={(e) => set('nombres', e.target.value)} />
              </Field>
              <Field label="Apellidos">
                <input className="input" value={form.apellidos} onChange={(e) => set('apellidos', e.target.value)} />
              </Field>
            </>}
            <Field label="Estado">
              <div className="flex gap-5 pt-1.5">
                <Radio label="Activo" checked={form.estado === 'activo'} onChange={() => set('estado', 'activo')} />
                <Radio label="Inactivo" checked={form.estado === 'inactivo'} onChange={() => set('estado', 'inactivo')} />
              </div>
            </Field>
          </div>
        )}

        {/* ---------- DATOS CONTRATO ---------- */}
        {tab === 1 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contrato maestro N°">
              <input className="input bg-cloud" value={form.contrato_maestro_nro} placeholder="(se genera al grabar)" readOnly />
            </Field>
            <Field label="Contrato hijo (FUEC generados)">
              <input className="input bg-cloud" value={editando ? String(fuecCount) : '0'} readOnly />
              <p className="mt-1 text-xs text-ink-soft">Aumenta automáticamente con cada FUEC que se genere para este cliente (módulo 4.6).</p>
            </Field>
            <div className="sm:col-span-2">
              <label className="label">Tipo de contrato</label>
              <select className="input" value={form.tipo_contrato || ''} onChange={(e) => aplicarTipoContrato(e.target.value)}>
                <option value="">Seleccione…</option>
                {TIPOS_CONTRATO.map((t) => <option key={t.label}>{t.label}</option>)}
              </select>
              <p className="mt-1 text-xs text-ink-soft">Al elegir el tipo, se completa automáticamente el objeto del contrato.</p>
            </div>

            <div className="sm:col-span-2">
              <label className="label">Objeto del contrato</label>
              <textarea className="input mt-1 h-28" value={form.objeto_contrato} onChange={(e) => set('objeto_contrato', e.target.value)} placeholder="Se completa solo al elegir el tipo de contrato; puedes modificarlo." />
              <p className="mt-1 text-xs text-ink-soft">Se completa automáticamente al elegir el tipo de contrato. Puedes editarlo libremente.</p>
            </div>

            {/* ---------- RUTAS AUTOMÁTICAS (PLAN DE RODAMIENTO) ---------- */}
            <div className="sm:col-span-2 border-t border-cloud-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="label !mb-0">🗓️ Generar rutas automáticas del plan de rodamiento</span>
                  <p className="mt-0.5 text-xs text-ink-soft">Al guardar un FUEC de este cliente, se crean solas las rutas de cada día de su vigencia.</p>
                </div>
                <Switch on={!!form.rodamiento_auto} onToggle={() => set('rodamiento_auto', !form.rodamiento_auto)} />
              </div>
              {form.rodamiento_auto && (
                <div className="mt-3 rounded-xl border border-cloud-line bg-cloud/50 p-3">
                  <label className="label">Días de operación</label>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {[['L', 1], ['M', 2], ['M', 3], ['J', 4], ['V', 5], ['S', 6], ['D', 0]].map(([lbl, dia], i) => {
                      const on = (form.dias_operacion || []).includes(dia)
                      return (
                        <button key={i} type="button"
                          onClick={() => set('dias_operacion', on ? (form.dias_operacion || []).filter((x) => x !== dia) : [...(form.dias_operacion || []), dia])}
                          className={`h-10 w-10 rounded-xl text-sm font-bold ${on ? 'bg-brand-500 text-white shadow-glow' : 'bg-white text-ink-soft border border-cloud-line'}`}>{lbl}</button>
                      )
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => set('dias_operacion', [1, 2, 3, 4, 5])} className="rounded-lg border border-cloud-line px-3 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50">Lunes a viernes</button>
                    <button type="button" onClick={() => set('dias_operacion', [1, 2, 3, 4, 5, 6])} className="rounded-lg border border-cloud-line px-3 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50">Lunes a sábado</button>
                    <button type="button" onClick={() => set('dias_operacion', [0, 1, 2, 3, 4, 5, 6])} className="rounded-lg border border-cloud-line px-3 py-1 text-xs font-bold text-brand-600 hover:bg-brand-50">Todos los días</button>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-cloud-line pt-3">
                    <div>
                      <span className="text-sm font-semibold text-ink">¿Trabaja festivos?</span>
                      <p className="text-xs text-ink-soft">Si está en No, los festivos de Colombia no generan ruta.</p>
                    </div>
                    <Switch on={!!form.trabaja_festivos} onToggle={() => set('trabaja_festivos', !form.trabaja_festivos)} />
                  </div>
                </div>
              )}
            </div>

            {/* ---------- CONTRATO CON VIGENCIA ---------- */}
            <div className="sm:col-span-2 border-t border-cloud-line pt-4">
              <div className="flex flex-wrap items-center gap-4">
                <span className="label !mb-0">¿Tiene contrato?</span>
                <Radio label="Sí" checked={form.tiene_contrato === 'si'} onChange={() => set('tiene_contrato', 'si')} />
                <Radio label="No" checked={form.tiene_contrato !== 'si'} onChange={() => set('tiene_contrato', 'no')} />
              </div>
              {form.tiene_contrato === 'si' && (
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Fecha inicial del contrato">
                    <input type="date" className="input" value={form.contrato_fecha_inicio || ''} onChange={(e) => set('contrato_fecha_inicio', e.target.value)} />
                  </Field>
                  <Field label="Fecha final del contrato">
                    <input type="date" className="input" value={form.contrato_fecha_fin || ''} onChange={(e) => set('contrato_fecha_fin', e.target.value)} />
                  </Field>
                  <p className="sm:col-span-2 text-xs text-ink-soft">Al generar un FUEC para este cliente, se avisará cuando falte un mes o menos para que venza el contrato.</p>
                </div>
              )}
            </div>

            {/* ---------- VEHÍCULOS ASOCIADOS ---------- */}
            <div className="sm:col-span-2 border-t border-cloud-line pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-ink">🚍 Vehículos asociados</p>
                  <p className="text-xs text-ink-soft">A qué vehículos presta servicio este cliente: todo el parque o solo algunos.</p>
                </div>
                <select className="input ml-auto w-auto" value={form.vehiculos_scope} onChange={(e) => set('vehiculos_scope', e.target.value)}>
                  <option value="todos">Todo el parque automotor</option>
                  <option value="seleccion">Solo vehículos seleccionados</option>
                </select>
              </div>
              {form.vehiculos_scope === 'seleccion' && (
                <div className="mt-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-faint">
                    Vehículos asociados {form.vehiculos_ids?.length ? `(${form.vehiculos_ids.length})` : ''}
                  </p>
                  {/* Buscador por placa (escribe para filtrar) */}
                  <input
                    className="input mb-3 uppercase"
                    value={vehBusca}
                    onChange={(e) => setVehBusca(e.target.value)}
                    placeholder="🔍 Buscar por placa… (ej. SOP584)"
                    autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} name="buscar_placa_cli"
                  />
                  <div className="flex flex-wrap gap-2">
                    {vehiculosMostrar.map((v) => {
                      const on = (form.vehiculos_ids || []).map(String).includes(String(v.id))
                      return (
                        <label key={v.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold ${on ? 'border-brand-400 bg-brand-50 text-brand-600' : 'border-cloud-line text-ink-soft'}`}>
                          <input type="checkbox" checked={on} onChange={() => toggleVehiculo(v.id)} />
                          {v.placa}
                        </label>
                      )
                    })}
                    {vehiculos.length === 0 && <span className="text-sm text-ink-faint">No hay vehículos registrados.</span>}
                    {vehiculos.length > 0 && vehiculosMostrar.length === 0 && (
                      <span className="text-sm text-ink-faint">Ninguna placa coincide con “{vehBusca}”.</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ---------- DATOS RESPONSABLE ---------- */}
        {tab === 2 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Documento responsable N°">
              <input className="input" value={form.doc_responsable} onChange={(e) => set('doc_responsable', e.target.value.replace(/\s/g, ''))} />
            </Field>
            <Field label="Nombre responsable">
              <input className="input" value={form.nombre_responsable} onChange={(e) => set('nombre_responsable', e.target.value)} />
            </Field>
            <Field label="Teléfono responsable">
              <input className="input" value={form.telefono_responsable} onChange={(e) => set('telefono_responsable', e.target.value.replace(/\s/g, ''))} />
            </Field>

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
                  <input className="input" value={form.direccion} onChange={(e) => set('direccion', e.target.value)} placeholder="Escribe la dirección completa" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {msg && <p className="rounded-xl bg-coral-400/15 px-4 py-2.5 text-sm font-medium text-coral-500">{msg}</p>}

      {/* Acciones */}
      <div className="flex flex-wrap justify-center gap-2">
        <button className="btn-primary" onClick={grabar} disabled={busy}>{busy ? 'Grabando…' : '💾 Grabar'}</button>
        <button className="btn-ghost" onClick={limpiar} disabled={busy}>Limpiar</button>
        <button className="btn-ghost" onClick={() => navigate('/clientes')} disabled={busy}>Retornar</button>
      </div>
    </div>
  )
}

function Field({ label, children, className = '' }) {
  return (
    <div className={className}>
      <span className="label">{label}</span>
      {children}
    </div>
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

// Interruptor on/off reutilizable.
function Switch({ on, onToggle }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on}
      className={`relative h-7 w-12 flex-none rounded-full transition ${on ? 'bg-brand-500' : 'bg-cloud-line'}`}>
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  )
}
