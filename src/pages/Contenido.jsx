import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import {
  listEmpresas, getSiteContent, saveSiteContent,
  listSiteMedia, addSiteMedia, deleteSiteMedia,
} from '../lib/db'
import { subirMedia } from '../lib/storage'
import { DEF_FUNCIONES, DEF_PASOS, DEF_CTA, DEF_FUNCIONES_EMP, DEF_PASOS_EMP } from '../lib/contenidoDefaults'

// Lee un archivo del computador y lo entrega como dataURL (para subirlo a Storage).
function leerArchivo(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(fr.result)
    fr.onerror = () => rej(new Error('No se pudo leer el archivo.'))
    fr.readAsDataURL(file)
  })
}
const tipoDeArchivo = (file) => {
  const t = (file?.type || '').toLowerCase()
  if (t.startsWith('image/')) return 'imagen'
  if (t.startsWith('video/')) return 'video'
  return 'documento'
}
const MB = (n) => (n / (1024 * 1024)).toFixed(1)

// Ejemplos predeterminados para la página de una empresa (se cargan con un botón).
const ejemploDescripcion = (nombre) => ({
  titulo: nombre || 'Transporte Especial',
  texto: 'Somos una empresa de transporte especial de pasajeros comprometida con la seguridad y el cumplimiento. Prestamos servicio a empresas, colegios y grupos, con conductores certificados, vehículos al día y todos los documentos en regla (FUEC, preoperacionales y mantenimiento).',
})
const EJEMPLO_CONTACTO = {
  whatsapp: '573001112233',
  correo: 'contacto@tuempresa.co',
  telefono: '+57 300 111 2233',
  ciudad: 'Bogotá, Colombia',
  horario: 'Lun a Vie 7:00 a. m. – 6:00 p. m.',
}

// Emojis sugeridos para los iconos de las funciones (transporte/logística).
const EMOJIS = ['📄', '✅', '🚐', '🚌', '🚍', '🛣️', '🗺️', '📍', '👥', '🧑‍✈️', '📊', '📈', '📱', '💻', '🔧', '🛠️', '🧾', '📋', '🛡️', '⛽', '📅', '🔔', '💳', '📦', '🏢', '🔒', '⭐', '🧭']

// Selector de icono: botones de emoji; el elegido queda resaltado.
function SelectorEmoji({ valor, onChange }) {
  return (
    <div>
      <span className="label">Icono</span>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => onChange(e)} title="Usar este icono"
            className={`grid h-9 w-9 place-items-center rounded-lg border text-lg transition ${valor === e ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200' : 'border-cloud-line bg-white hover:bg-cloud'}`}>
            {e}
          </button>
        ))}
      </div>
    </div>
  )
}

// Campo de texto reutilizable (una línea o área).
function Campo({ label, valor, onChange, area = false, ph = '' }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {area
        ? <textarea className="input mt-1 min-h-[90px]" value={valor || ''} placeholder={ph} onChange={(e) => onChange(e.target.value)} />
        : <input className="input mt-1" value={valor || ''} placeholder={ph} onChange={(e) => onChange(e.target.value)} />}
    </label>
  )
}

// ---------- Subir / listar / borrar archivos (galería o documentos) ----------
function Medios({ empresaId, seccion, soloDocumentos = false }) {
  const [items, setItems] = useState([])
  const [cargando, setCargando] = useState(true)
  const [subiendo, setSubiendo] = useState(false)
  const [msg, setMsg] = useState('')
  const inputRef = useRef(null)

  async function cargar() {
    setCargando(true)
    setItems(await listSiteMedia({ empresaId, seccion }).catch(() => []))
    setCargando(false)
  }
  useEffect(() => { cargar() }, [empresaId, seccion])

  async function subir(e) {
    const files = [...(e.target.files || [])]
    if (inputRef.current) inputRef.current.value = ''
    if (!files.length) return
    setSubiendo(true); setMsg('')
    let ok = 0, fail = 0
    for (const file of files) {
      try {
        if (file.size > 48 * 1024 * 1024) { setMsg(`⚠️ "${file.name}" pesa ${MB(file.size)} MB; el máximo recomendado es 48 MB.`); fail++; continue }
        const dataUrl = await leerArchivo(file)
        const url = await subirMedia(dataUrl, empresaId)
        await addSiteMedia({ empresaId, seccion, tipo: soloDocumentos ? 'documento' : tipoDeArchivo(file), url, titulo: file.name, orden: items.length + ok })
        ok++
      } catch (err) { fail++; console.warn(err) }
    }
    setSubiendo(false)
    setMsg(`${ok} archivo(s) subido(s)${fail ? `, ${fail} con problema` : ''}.`)
    cargar()
  }

  async function quitar(id) {
    if (!window.confirm('¿Quitar este archivo del sitio? Dejará de mostrarse a los visitantes.')) return
    await deleteSiteMedia(id).catch(() => {})
    cargar()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={subiendo} onClick={() => inputRef.current?.click()}>
          {subiendo ? 'Subiendo…' : (soloDocumentos ? '📄 Subir documentos' : '📷 Subir imágenes o videos')}
        </button>
        <input
          ref={inputRef} type="file" multiple hidden onChange={subir}
          accept={soloDocumentos ? '.pdf,.doc,.docx,application/pdf' : 'image/*,video/*'}
        />
        {msg && <span className="text-sm text-ink-soft">{msg}</span>}
      </div>
      <p className="text-xs text-ink-faint">
        Puedes subir varios a la vez. {soloDocumentos ? 'Se recomienda PDF.' : 'Imágenes (JPG, PNG, WEBP) o videos (MP4, WEBM).'} Máximo 48 MB por archivo.
      </p>

      {cargando ? (
        <p className="text-ink-faint">Cargando…</p>
      ) : !items.length ? (
        <div className="card p-6 text-sm text-ink-soft">Todavía no has subido nada aquí.</div>
      ) : soloDocumentos ? (
        <ul className="flex flex-col gap-2">
          {items.map((m) => (
            <li key={m.id} className="card flex items-center justify-between gap-3 p-3">
              <a href={m.url} target="_blank" rel="noreferrer" className="truncate text-sm font-semibold text-ink hover:underline">📄 {m.titulo || 'Documento'}</a>
              <button className="btn-ghost text-coral-500" onClick={() => quitar(m.id)}>Quitar</button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          {items.map((m) => (
            <figure key={m.id} className="card overflow-hidden p-0">
              {m.tipo === 'video'
                ? <video src={m.url} controls className="h-36 w-full bg-black object-cover" />
                : <img src={m.url} alt={m.titulo || ''} className="h-36 w-full object-cover" />}
              <figcaption className="flex items-center justify-between gap-2 p-2">
                <span className="truncate text-xs text-ink-soft">{m.titulo || ''}</span>
                <button className="btn-ghost text-xs text-coral-500" onClick={() => quitar(m.id)}>Quitar</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Contenido() {
  const { esAdmin } = useAuth()
  const { empresa } = useEmpresa() || {}
  // Si estás DENTRO de una empresa (su plataforma/subdominio), el editor se limita a ESA empresa.
  const empresaActiva = empresa && !(empresa.es_maestra || empresa.id === 'movtek' || (empresa.nombre || '').toLowerCase() === 'movtek') ? empresa : null
  const bloqueado = !!empresaActiva

  const [empresas, setEmpresas] = useState([])
  const [ambito, setAmbito] = useState(empresaActiva ? empresaActiva.id : 'landing')   // 'landing' o el id de una empresa
  const [tab, setTab] = useState('textos')
  const [cont, setCont] = useState({})
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [msg, setMsg] = useState('')

  // Si la empresa activa llega/cambia, fija el ámbito a esa empresa.
  useEffect(() => { if (empresaActiva && String(ambito) !== String(empresaActiva.id)) setAmbito(empresaActiva.id) }, [empresaActiva?.id])

  const empresaId = ambito === 'landing' ? null : ambito
  const esLanding = ambito === 'landing'
  const empresaSel = empresas.find((e) => String(e.id) === String(ambito)) || (empresaActiva && String(empresaActiva.id) === String(ambito) ? empresaActiva : null)

  // Rellena los campos con un ejemplo predeterminado (reemplaza lo que haya).
  const usarEjemploDescripcion = () => setCont((c) => ({ ...c, descripcion: ejemploDescripcion(empresaSel?.nombre) }))
  const usarEjemploContacto = () => setCont((c) => ({ ...c, contacto: { ...EJEMPLO_CONTACTO } }))

  useEffect(() => {
    listEmpresas().then((e) => setEmpresas((e || []).filter((x) => !(x.es_maestra || x.id === 'movtek' || (x.nombre || '').toLowerCase() === 'movtek')))).catch(() => {})
  }, [])

  useEffect(() => {
    setCargando(true); setMsg('')
    setTab(esLanding ? 'textos' : 'descripcion')
    getSiteContent(empresaId).then((c) => {
      // En la landing, si aún no se han editado las secciones, se parte de los
      // textos actuales para que el editor aparezca lleno y solo se retoque.
      const base = (ambito === 'landing')
        ? { funciones: DEF_FUNCIONES, pasos: DEF_PASOS, cta: DEF_CTA }
        : { funciones: DEF_FUNCIONES_EMP, pasos: DEF_PASOS_EMP }
      setCont({ ...base, ...(c || {}) })
    }).catch(() => setCont({})).finally(() => setCargando(false))
  }, [ambito])

  const set = (clave, campo, valor) => setCont((c) => ({ ...c, [clave]: { ...(c[clave] || {}), [campo]: valor } }))
  // Edición de listas (funciones, pasos).
  const setItem = (clave, idx, campo, v) => setCont((c) => { const b = c[clave] || {}; const items = [...(b.items || [])]; items[idx] = { ...items[idx], [campo]: v }; return { ...c, [clave]: { ...b, items } } })
  const addItem = (clave, nuevo) => setCont((c) => { const b = c[clave] || {}; return { ...c, [clave]: { ...b, items: [...(b.items || []), nuevo] } } })
  const delItem = (clave, idx) => setCont((c) => { const b = c[clave] || {}; return { ...c, [clave]: { ...b, items: (b.items || []).filter((_, i) => i !== idx) } } })
  const moveItem = (clave, idx, dir) => setCont((c) => { const b = c[clave] || {}; const items = [...(b.items || [])]; const j = idx + dir; if (j < 0 || j >= items.length) return c;[items[idx], items[j]] = [items[j], items[idx]]; return { ...c, [clave]: { ...b, items } } })

  // ¿El contenido que volvió de la base coincide con lo que intentamos guardar?
  // Si NO coincide, la base aceptó la orden pero no conservó el cambio (típico de un
  // permiso RLS): hay que avisar de verdad, no mostrar "Guardado" en falso.
  const mismoContenido = (a, b) => {
    a = a || {}; b = b || {}
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of keys) {
      const va = a[k], vb = b[k]
      if (va && typeof va === 'object' || vb && typeof vb === 'object') {
        if (JSON.stringify(va ?? null) !== JSON.stringify(vb ?? null)) return false
      } else if (String(va ?? '').trim() !== String(vb ?? '').trim()) return false
    }
    return true
  }
  const MSG_NO_GUARDO = '⚠️ Se envió, pero la base de datos NO conservó los cambios (suele ser un permiso). Tu texto sigue aquí, no se perdió. Reintenta; si persiste, avísame para revisar los permisos.'

  async function guardarVarias(claves) {
    setGuardando(true); setMsg('')
    try {
      for (const k of claves) await saveSiteContent(k, cont[k] || {}, empresaId)
      // Relee de la base y confirma que de verdad quedó guardado.
      const fresco = await getSiteContent(empresaId).catch(() => null)
      const ok = !fresco || claves.every((k) => mismoContenido(fresco[k], cont[k]))
      setMsg(ok ? '✅ Guardado. Los cambios ya se ven en la página.' : MSG_NO_GUARDO)
    } catch (e) { setMsg('⚠️ No se pudo guardar: ' + (e?.message || e)) }
    setGuardando(false)
  }

  async function guardar(clave) {
    setGuardando(true); setMsg('')
    try {
      await saveSiteContent(clave, cont[clave] || {}, empresaId)
      // Relee de la base y confirma que de verdad quedó guardado (no "Guardado" en falso).
      const fresco = await getSiteContent(empresaId).catch(() => null)
      const ok = !fresco || mismoContenido(fresco[clave], cont[clave])
      setMsg(ok ? '✅ Guardado. Los cambios ya se ven en la página.' : MSG_NO_GUARDO)
    } catch (e) {
      setMsg('⚠️ No se pudo guardar: ' + (e?.message || e))
    }
    setGuardando(false)
  }

  // Mostrar / ocultar una sección en la página pública (se guarda de inmediato).
  const [visBusy, setVisBusy] = useState('')
  async function toggleVisible(sec) {
    if (visBusy) return
    const actual = cont.visibilidad || {}
    const visibleAhora = actual[sec] !== false
    const nuevo = { ...actual, [sec]: !visibleAhora }
    setCont((c) => ({ ...c, visibilidad: nuevo }))   // cambio inmediato en pantalla
    setVisBusy(sec); setMsg('')
    try {
      await saveSiteContent('visibilidad', nuevo, empresaId)
    } catch (e) {
      // Si falló el guardado, revertimos el cambio en pantalla.
      setCont((c) => ({ ...c, visibilidad: actual }))
      setMsg('⚠️ No se pudo guardar: ' + (e?.message || e))
    }
    setVisBusy('')
  }

  if (!esAdmin) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm font-semibold text-ink">Acceso restringido</p>
        <p className="mt-1 text-sm text-ink-soft">Solo el administrador del sistema puede editar el contenido del sitio.</p>
      </div>
    )
  }

  const tabsLanding = [['textos', '📝 Textos'], ['secciones', '🧩 Secciones'], ['mvv', '🎯 Misión y valores'], ['contacto', '📞 Contacto'], ['galeria', '🖼️ Galería'], ['documentos', '📄 Documentos'], ['clientes', '🤝 Clientes / Aliados']]
  const tabsEmpresa = [['descripcion', '📝 Descripción'], ['secciones', '🧩 Servicios y pasos'], ['mvv', '🎯 Misión y valores'], ['contacto', '📞 Contacto'], ['galeria', '🖼️ Galería'], ['documentos', '📄 Documentos'], ['clientes', '🤝 Clientes / Aliados']]
  const tabs = esLanding ? tabsLanding : tabsEmpresa
  const hero = cont.hero || {}
  const contacto = cont.contacto || {}
  const desc = cont.descripcion || {}
  const funciones = cont.funciones || DEF_FUNCIONES
  const pasos = cont.pasos || DEF_PASOS
  const cta = cont.cta || DEF_CTA
  const mvv = cont.mvv || {}
  const vis = cont.visibilidad || {}
  const esVisible = (sec) => vis[sec] !== false
  // Botón para mostrar u ocultar una sección en la página pública.
  const IconOjo = ({ abierto }) => abierto ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" /><circle cx="12" cy="12" r="3" /></svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
  )
  const barraVis = (sec) => (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cloud-line bg-cloud/50 px-3.5 py-2.5">
      <span className="text-sm font-semibold text-ink-soft">Mostrar esta sección en la página pública</span>
      <button onClick={() => toggleVisible(sec)} disabled={visBusy === sec}
        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-bold transition disabled:opacity-60 ${esVisible(sec) ? 'bg-brand-500 text-white shadow-glow' : 'border border-cloud-line bg-white text-ink-soft'}`}>
        <IconOjo abierto={esVisible(sec)} />
        {visBusy === sec ? 'Guardando…' : esVisible(sec) ? 'Visible · clic para ocultar' : 'Oculta · clic para mostrar'}
      </button>
    </div>
  )

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-ink">🎨 Contenido del sitio</h1>
        <p className="mt-1 text-sm text-ink-soft">Cambia textos, datos de contacto, imágenes, videos y documentos sin tocar el código. Lo que guardes aquí se ve de inmediato en la página.</p>
      </div>

      {/* Ámbito: dentro de una empresa, solo esa empresa; en Movtek, se puede elegir. */}
      {bloqueado ? (
        <div className="max-w-sm">
          <span className="label">Estás editando</span>
          <div className="mt-1 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-bold text-brand-700">
            Empresa · {empresaActiva?.nombre}
          </div>
          <p className="mt-1 text-xs text-ink-faint">Dentro de esta empresa solo puedes editar su propia página. Para editar la página principal u otra empresa, entra desde Movtek (movtek.co).</p>
        </div>
      ) : (
        <label className="block max-w-sm">
          <span className="label">¿Qué página quieres editar?</span>
          <select className="input mt-1" value={ambito} onChange={(e) => setAmbito(e.target.value)}>
            <option value="landing">Página principal (Movtek)</option>
            {empresas.map((e) => <option key={e.id} value={e.id}>Empresa · {e.nombre}</option>)}
          </select>
        </label>
      )}

      {/* Pestañas */}
      <div className="flex flex-wrap gap-2">
        {tabs.map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)}
            className={tab === k ? 'btn-primary' : 'btn-ghost'}>{t}</button>
        ))}
      </div>

      {msg && <div className="card p-3 text-sm text-ink">{msg}</div>}

      {cargando ? (
        <p className="text-ink-faint">Cargando…</p>
      ) : (
        <div className="card p-5">
          {/* TEXTOS (solo landing) */}
          {tab === 'textos' && esLanding && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-ink-soft">Encabezado principal de la página de inicio.</p>
              <Campo label="Etiqueta pequeña (arriba del título)" valor={hero.badge} ph="Plataforma para transporte especial" onChange={(v) => set('hero', 'badge', v)} />
              <Campo label="Título" valor={hero.titulo} ph="El software que pone a rodar tu" onChange={(v) => set('hero', 'titulo', v)} />
              <Campo label="Parte resaltada del título" valor={hero.destacado} ph="empresa de transporte" onChange={(v) => set('hero', 'destacado', v)} />
              <Campo label="Texto debajo del título" area valor={hero.subtitulo} ph="Describe en una o dos frases qué ofreces." onChange={(v) => set('hero', 'subtitulo', v)} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="Texto del botón principal" valor={hero.btn1} ph="Ver empresas" onChange={(v) => set('hero', 'btn1', v)} />
                <Campo label="Texto del botón secundario" valor={hero.btn2} ph="Conocer funciones" onChange={(v) => set('hero', 'btn2', v)} />
              </div>
              <div><button className="btn-primary" disabled={guardando} onClick={() => guardar('hero')}>{guardando ? 'Guardando…' : 'Guardar textos'}</button></div>
            </div>
          )}

          {/* SECCIONES (landing y empresa): funciones/servicios, pasos y (solo landing) llamado final */}
          {tab === 'secciones' && (
            <div className="flex flex-col gap-8">
              {/* Funciones / Servicios */}
              <div className="flex flex-col gap-3">
                {!esLanding && barraVis('servicios')}
                <h3 className="font-display text-lg font-bold text-ink">Sección “{esLanding ? 'Funciones' : 'Servicios'}”</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Título de la sección" valor={funciones.titulo} onChange={(v) => set('funciones', 'titulo', v)} />
                  <Campo label="Texto debajo del título" valor={funciones.subtitulo} onChange={(v) => set('funciones', 'subtitulo', v)} />
                </div>
                <div className="flex flex-col gap-3">
                  {(funciones.items || []).map((f, i, arr) => (
                    <div key={i} className="rounded-xl border border-cloud-line bg-cloud/40 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink-faint">Tarjeta {i + 1}</span>
                        <div className="flex gap-1">
                          <button className="btn-ghost px-2 py-1 text-xs" disabled={i === 0} onClick={() => moveItem('funciones', i, -1)}>↑</button>
                          <button className="btn-ghost px-2 py-1 text-xs" disabled={i === arr.length - 1} onClick={() => moveItem('funciones', i, 1)}>↓</button>
                          <button className="btn-ghost px-2 py-1 text-xs text-coral-500" onClick={() => delItem('funciones', i)}>Quitar</button>
                        </div>
                      </div>
                      <div className="mt-2"><SelectorEmoji valor={f.ic} onChange={(v) => setItem('funciones', i, 'ic', v)} /></div>
                      <div className="mt-2"><Campo label="Título" valor={f.t} onChange={(v) => setItem('funciones', i, 't', v)} /></div>
                      <div className="mt-2"><Campo label="Descripción" area valor={f.d} onChange={(v) => setItem('funciones', i, 'd', v)} /></div>
                    </div>
                  ))}
                  <div><button className="btn-ghost" onClick={() => addItem('funciones', { ic: '⭐', t: esLanding ? 'Nueva función' : 'Nuevo servicio', d: '' })}>➕ Agregar {esLanding ? 'función' : 'servicio'}</button></div>
                </div>
              </div>

              {/* Pasos */}
              <div className="flex flex-col gap-3 border-t border-cloud-line pt-6">
                {!esLanding && barraVis('pasos')}
                <h3 className="font-display text-lg font-bold text-ink">Sección “{esLanding ? 'Cómo funciona' : 'Cómo trabajamos'}”</h3>
                <Campo label="Título de la sección" valor={pasos.titulo} onChange={(v) => set('pasos', 'titulo', v)} />
                <div className="flex flex-col gap-3">
                  {(pasos.items || []).map((p, i, arr) => (
                    <div key={i} className="rounded-xl border border-cloud-line bg-cloud/40 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-ink-faint">Paso {i + 1}</span>
                        <div className="flex gap-1">
                          <button className="btn-ghost px-2 py-1 text-xs" disabled={i === 0} onClick={() => moveItem('pasos', i, -1)}>↑</button>
                          <button className="btn-ghost px-2 py-1 text-xs" disabled={i === arr.length - 1} onClick={() => moveItem('pasos', i, 1)}>↓</button>
                          <button className="btn-ghost px-2 py-1 text-xs text-coral-500" onClick={() => delItem('pasos', i)}>Quitar</button>
                        </div>
                      </div>
                      <div className="mt-2"><Campo label="Título" valor={p.t} onChange={(v) => setItem('pasos', i, 't', v)} /></div>
                      <div className="mt-2"><Campo label="Descripción" area valor={p.d} onChange={(v) => setItem('pasos', i, 'd', v)} /></div>
                    </div>
                  ))}
                  <div><button className="btn-ghost" onClick={() => addItem('pasos', { t: 'Nuevo paso', d: '' })}>➕ Agregar paso</button></div>
                </div>
              </div>

              {/* Llamado final (solo página principal) */}
              {esLanding && (
                <div className="flex flex-col gap-3 border-t border-cloud-line pt-6">
                  <h3 className="font-display text-lg font-bold text-ink">Llamado final</h3>
                  <Campo label="Título" valor={cta.titulo} onChange={(v) => set('cta', 'titulo', v)} />
                  <Campo label="Texto" area valor={cta.texto} onChange={(v) => set('cta', 'texto', v)} />
                </div>
              )}

              <div><button className="btn-primary" disabled={guardando} onClick={() => guardarVarias(esLanding ? ['funciones', 'pasos', 'cta'] : ['funciones', 'pasos'])}>{guardando ? 'Guardando…' : 'Guardar secciones'}</button></div>
            </div>
          )}

          {/* MISIÓN, VISIÓN Y VALORES (página principal o empresa) */}
          {tab === 'mvv' && (
            <div className="flex flex-col gap-4">
              {barraVis('mvv')}
              <p className="text-sm text-ink-soft">Aparecen en {esLanding ? 'la página principal' : 'la portada de esta empresa'}. Deja en blanco lo que no quieras mostrar.</p>
              <Campo label="Misión" area valor={mvv.mision} ph="¿Para qué existe la empresa? Ej. Prestar un servicio de transporte seguro y puntual…" onChange={(v) => set('mvv', 'mision', v)} />
              <Campo label="Visión" area valor={mvv.vision} ph="¿A dónde quiere llegar? Ej. Ser la empresa líder en transporte especial de la región…" onChange={(v) => set('mvv', 'vision', v)} />
              <Campo label="Valores (uno por línea)" area valor={mvv.valores} ph={'Seguridad\nPuntualidad\nRespeto\nCompromiso'} onChange={(v) => set('mvv', 'valores', v)} />
              <div><button className="btn-primary" disabled={guardando} onClick={() => guardar('mvv')}>{guardando ? 'Guardando…' : 'Guardar misión y valores'}</button></div>
            </div>
          )}

          {/* CONTACTO (página principal o empresa) */}
          {tab === 'contacto' && (
            <div className="flex flex-col gap-4">
              {barraVis('contacto')}
              <p className="text-sm text-ink-soft">Estos datos aparecen en la sección “Contacto” de {esLanding ? 'la página principal' : 'la portada de esta empresa'}.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo label="WhatsApp (solo números, con indicativo)" valor={contacto.whatsapp} ph="573001112233" onChange={(v) => set('contacto', 'whatsapp', v)} />
                <Campo label="Teléfono fijo / celular" valor={contacto.telefono} ph="+57 300 111 2233" onChange={(v) => set('contacto', 'telefono', v)} />
                <Campo label="Correo" valor={contacto.correo} ph="contacto@tuempresa.co" onChange={(v) => set('contacto', 'correo', v)} />
                <Campo label="Ciudad" valor={contacto.ciudad} ph="Bogotá, Colombia" onChange={(v) => set('contacto', 'ciudad', v)} />
              </div>
              <Campo label="Horario de atención" valor={contacto.horario} ph="Lun a Vie 8:00 a.m. – 6:00 p.m." onChange={(v) => set('contacto', 'horario', v)} />
              <div><button className="btn-primary" disabled={guardando} onClick={() => guardar('contacto')}>{guardando ? 'Guardando…' : 'Guardar contacto'}</button></div>
            </div>
          )}

          {/* DESCRIPCIÓN (solo empresa) */}
          {tab === 'descripcion' && !esLanding && (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-ink-soft">Texto de presentación de esta empresa.</p>
              <Campo label="Título" valor={desc.titulo} ph="Nombre o eslogan de la empresa" onChange={(v) => set('descripcion', 'titulo', v)} />
              <Campo label="Descripción" area valor={desc.texto} ph="Cuenta quiénes son y qué servicios prestan." onChange={(v) => set('descripcion', 'texto', v)} />
              <div><button className="btn-primary" disabled={guardando} onClick={() => guardar('descripcion')}>{guardando ? 'Guardando…' : 'Guardar descripción'}</button></div>
            </div>
          )}

          {/* GALERÍA */}
          {tab === 'galeria' && (
            <div className="flex flex-col gap-3">
              {barraVis('galeria')}
              <p className="text-sm text-ink-soft">Fotos y videos que se mostrarán {esLanding ? 'en la página principal' : 'en la página de esta empresa'}.</p>
              <Medios empresaId={empresaId} seccion="galeria" />
            </div>
          )}

          {/* DOCUMENTOS */}
          {tab === 'documentos' && (
            <div className="flex flex-col gap-3">
              {barraVis('documentos')}
              <p className="text-sm text-ink-soft">Archivos que los visitantes podrán descargar (folletos, formatos, tarifas, etc.).</p>
              <Medios empresaId={empresaId} seccion="documento" soloDocumentos />
            </div>
          )}

          {/* CLIENTES / ALIADOS: logos de las empresas con las que trabajas */}
          {tab === 'clientes' && (
            <div className="flex flex-col gap-3">
              {barraVis('clientes')}
              <p className="text-sm text-ink-soft">Sube el logo de cada empresa o entidad con la que trabajas. Se verán en una franja de “Clientes y aliados” {esLanding ? 'en la página principal' : 'en la portada de esta empresa'}.</p>
              <p className="text-xs text-ink-faint">💡 Recomendación: usa logos en PNG con fondo transparente para que se vean parejos.</p>
              <Medios empresaId={empresaId} seccion="clientes" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
