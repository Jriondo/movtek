import { useEffect, useState } from 'react'
import { getEmpresaPorSlug, getSiteContent, listSiteMedia } from '../lib/db'
import { SLUG_EMPRESA, BASENAME } from '../lib/baseUrl'
import { applyTheme } from '../lib/theme'
import { setSEO } from '../lib/seo'
import { useEmpresa } from '../context/EmpresaContext'
import { DEF_FUNCIONES_EMP, DEF_PASOS_EMP, pick } from '../lib/contenidoDefaults'
import { getTema, setTema } from '../lib/tema'
import movtekLogo from '../assets/movtek-logo.webp'

// Portada pública de una empresa (su subdominio: laempresa.movtek.co, sin sesión).
// Diseño elegante con la MARCA de cada empresa (colores automáticos por tema):
// hero con vistazo a la plataforma, servicios, cómo trabajamos, y las secciones
// editables desde "Contenido del sitio" (nosotros, galería, documentos, clientes, contacto).

// Chips rápidos bajo el título.
const CHIPS = ['FUEC verificable por QR', 'Preoperacional diario', 'Flota controlada', 'Atención cercana']

// Selector de tema para el VISITANTE de la página pública: Claro / Oscuro / Automático.
function TemaSwitch() {
  const [t, setT] = useState(getTema())
  const cambiar = (v) => { setT(v); setTema(v) }
  const opc = [['light', 'Claro'], ['auto', 'Auto'], ['dark', 'Oscuro']]
  return (
    <div className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-1 rounded-full border border-cloud-line bg-white/95 p-1 text-[11px] shadow-lg ring-1 ring-black/5 backdrop-blur">
      {opc.map(([v, lbl]) => (
        <button key={v} onClick={() => cambiar(v)} title={`Ver en modo ${lbl}`} aria-label={`Ver en modo ${lbl}`}
          className={`rounded-full px-2.5 py-1 font-semibold transition ${t === v ? 'bg-brand-500 text-white shadow-sm' : 'text-ink-soft hover:text-ink'}`}>
          {lbl}
        </button>
      ))}
    </div>
  )
}

// Espacio reservado cuando una sección está visible pero aún no tiene contenido cargado.
function Vacio({ texto }) {
  return (
    <div className="mt-10 rounded-2xl border border-dashed border-cloud-line bg-cloud px-6 py-12 text-center">
      <p className="text-sm font-semibold text-ink-soft">{texto}</p>
    </div>
  )
}

// Vistazo a la plataforma (solo CSS/SVG), para que el hero se sienta real y profesional.
// Usa colores FIJOS (slate) para que se vea igual de bien en modo claro y oscuro.
function Mockup({ dominio }) {
  return (
    <div className="relative mx-auto w-full max-w-md lg:mx-0">
      <div className="animate-[flota_6s_ease-in-out_infinite] rounded-3xl border border-black/5 bg-white/95 p-4 shadow-2xl backdrop-blur">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <span className="h-2.5 w-2.5 rounded-full bg-coral-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-mint-500" />
          <span className="ml-2 truncate text-xs font-bold text-slate-500">{dominio}</span>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <div>
            <p className="font-display text-sm font-extrabold text-slate-900">Preoperacional de hoy</p>
            <p className="text-[11px] text-slate-400">Vehículo PBA-471 · Conductor en ruta</p>
          </div>
          <span className="rounded-full bg-mint-500/15 px-2.5 py-1 text-[11px] font-bold text-mint-600">Al día</span>
        </div>
        <div className="mt-3 space-y-2">
          {['Frenos y luces', 'Llantas y presión', 'Niveles y fugas', 'Documentos vigentes'].map((x) => (
            <div key={x} className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-mint-500 text-[11px] font-bold text-white">✓</span>
              <span className="text-xs font-semibold text-slate-800">{x}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 h-9 rounded-xl bg-brand-500 shadow-glow" />
      </div>

      <div className="absolute -bottom-6 -left-4 w-44 animate-[flota_6s_ease-in-out_infinite_0.8s] rounded-2xl border border-black/5 bg-white/95 p-3 shadow-2xl sm:-left-10">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" className="h-9 w-9 flex-none text-slate-900" aria-hidden="true">
            <path fill="currentColor" d="M3 3h8v8H3V3m2 2v4h4V5H5m8-2h8v8h-8V3m2 2v4h4V5h-4M3 13h8v8H3v-8m2 2v4h4v-4H5m13-2h3v2h-3v-2m0 3h2v2h-2v-2m-3 0h2v2h-2v-2m3 3h3v3h-3v-3m-3 0h2v3h-2v-3Z" />
          </svg>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-900">FUEC verificado</p>
            <p className="text-[10px] font-semibold text-mint-600">✓ Válido por QR</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function EmpresaPublica() {
  const slug = SLUG_EMPRESA
  // Enlace de "Ingresar" que CONSERVA la empresa actual (subdominio o /e/<slug>).
  const ingresarHref = (BASENAME === '/' ? '' : BASENAME) + '/ingresar'
  const { entrarAEmpresa } = useEmpresa() || {}
  const [empresa, setEmpresa] = useState(undefined)
  const [desc, setDesc] = useState({})
  const [contacto, setContacto] = useState({})
  const [mvv, setMvv] = useState({})
  const [vis, setVis] = useState({})
  const [funciones, setFunciones] = useState(DEF_FUNCIONES_EMP)
  const [pasos, setPasos] = useState(DEF_PASOS_EMP)
  const [galeria, setGaleria] = useState([])
  const [documentos, setDocumentos] = useState([])
  const [clientes, setClientes] = useState([])
  const [activa, setActiva] = useState('')   // sección visible ahora (para resaltar el menú)

  useEffect(() => {
    let vivo = true
    getEmpresaPorSlug(slug).then((e) => {
      if (!vivo) return
      setEmpresa(e || null)
      if (e?.color_primario) applyTheme({ primary: e.color_primario, accent: e.color_acento })
      if (e) entrarAEmpresa?.(e)   // deja fijada la empresa para que el login sea el suyo
      if (e?.id) {
        getSiteContent(e.id).then((c) => {
          if (!vivo) return
          setDesc(c?.descripcion || {}); setContacto(c?.contacto || {}); setMvv(c?.mvv || {}); setVis(c?.visibilidad || {})
          if (c?.funciones?.items?.length) setFunciones({ ...DEF_FUNCIONES_EMP, ...c.funciones })
          if (c?.pasos?.items?.length) setPasos({ ...DEF_PASOS_EMP, ...c.pasos })
        }).catch(() => {})
        listSiteMedia({ empresaId: e.id, seccion: 'galeria' }).then((g) => vivo && setGaleria(g || [])).catch(() => {})
        listSiteMedia({ empresaId: e.id, seccion: 'documento' }).then((d) => vivo && setDocumentos(d || [])).catch(() => {})
        listSiteMedia({ empresaId: e.id, seccion: 'clientes' }).then((x) => vivo && setClientes(x || [])).catch(() => {})
      }
    }).catch(() => vivo && setEmpresa(null))
    return () => { vivo = false }
  }, [slug])

  // SEO: título y descripción propios de esta empresa (para Google y al compartir).
  useEffect(() => {
    if (!empresa) return
    const n = empresa.nombre || 'Empresa de transporte'
    const d = ((desc.texto || '').trim()) ||
      `${n}: transporte especial de pasajeros. FUEC, preoperacionales y gestión de flota.`
    setSEO({
      title: `${n} · Transporte especial de pasajeros`,
      description: d.slice(0, 160),
      image: empresa.logo_url || undefined,
      url: typeof window !== 'undefined' ? window.location.origin + '/' : undefined,
    })
  }, [empresa, desc])

  // Resalta en el menú la sección que el visitante está viendo mientras baja.
  useEffect(() => {
    if (!empresa) return
    const ids = ['servicios', 'nosotros', 'galeria', 'documentos', 'clientes', 'contacto']
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean)
    if (!els.length) return
    const obs = new IntersectionObserver((entradas) => {
      const vistas = entradas.filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (vistas[0]) setActiva(vistas[0].target.id)
    }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 })
    els.forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [empresa, vis, galeria.length, documentos.length, clientes.length])

  if (empresa === undefined) return <div className="grid min-h-screen place-items-center text-ink-faint">Cargando…</div>
  if (empresa === null) return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="text-4xl">🔎</div>
        <h1 className="mt-3 font-display text-xl font-extrabold text-ink">Empresa no encontrada</h1>
        <p className="mt-2 text-sm text-ink-soft">Esta dirección no corresponde a ninguna empresa. Verifica el enlace.</p>
      </div>
    </div>
  )

  const nombre = empresa.nombre || 'Nuestra empresa'
  const titulo = (desc.titulo || '').trim() || nombre
  const texto = (desc.texto || '').trim() || 'Transporte especial de pasajeros con seguridad, puntualidad y todos los documentos en regla. Ingresa con tu usuario para gestionar la operación.'
  const dominio = `${slug || 'tu-empresa'}.movtek.co`

  // ¿La empresa dejó visible esta sección? (por defecto sí, salvo que la oculte)
  const ver = (sec) => vis[sec] !== false

  // Enlace del menú con "pastilla" cuando es la sección que se está viendo (scroll-spy).
  const NavLink = ({ id, children, bp = 'md:block' }) => {
    const on = activa === id
    return (
      <a href={`#${id}`}
        className={`hidden ${bp} rounded-full px-3 py-1.5 text-sm font-semibold transition-all duration-300 ${on ? 'bg-brand-500 text-white shadow-glow' : 'text-ink-soft hover:bg-cloud hover:text-ink'}`}>
        <span className="inline-flex items-center gap-1.5">
          {on && <span className="h-1.5 w-1.5 rounded-full bg-white/90" />}
          {children}
        </span>
      </a>
    )
  }

  // Datos de contacto: primero lo que la empresa cargó en "Contenido del sitio";
  // si aún no ha cargado nada, se usan los datos propios de la empresa (teléfono,
  // correo, ciudad, dirección) para que la sección NUNCA quede vacía.
  const val = (s) => (s == null ? '' : String(s).trim())
  const primerNum = (s) => val(s).split(/[,/;|]/)[0].trim()
  const cWa = val(contacto.whatsapp) || primerNum(empresa.telefonos)
  const cCorreo = val(contacto.correo) || val(empresa.email)
  const cTel = val(contacto.telefono) || primerNum(empresa.telefonos)
  const cCiudad = val(contacto.ciudad) || val(empresa.ciudad)
  const cDireccion = val(contacto.direccion) || val(empresa.direccion)
  const cHorario = val(contacto.horario)
  const waLink = cWa ? `https://wa.me/${cWa.replace(/\D/g, '')}` : ''
  const telLink = cTel ? `tel:${cTel.replace(/[^\d+]/g, '')}` : ''
  const hayContacto = !!(cWa || cCorreo || cTel || cCiudad || cDireccion || cHorario) && ver('contacto')
  const marca = empresa.color_primario || '#16a34a'

  // Misión, visión y valores: si la empresa aún no los ha escrito, se muestra un
  // texto profesional por defecto (con el nombre de la empresa) para que la sección
  // "Quiénes somos" NUNCA quede vacía. Lo que escriba en el módulo manda.
  const DEF_MISION = `En ${nombre} prestamos servicio de transporte especial de pasajeros con seguridad, puntualidad y cumplimiento, cuidando cada viaje y a cada persona que transportamos.`
  const DEF_VISION = 'Ser una empresa de transporte especial reconocida por su confiabilidad, su flota en regla y su atención cercana, creciendo de la mano de nuestros clientes y aliados.'
  const DEF_VALORES = ['Seguridad', 'Puntualidad', 'Cumplimiento', 'Respeto', 'Responsabilidad']
  const mMision = val(mvv.mision) || DEF_MISION
  const mVision = val(mvv.vision) || DEF_VISION
  const mValores = val(mvv.valores) ? val(mvv.valores).split('\n').map((s) => s.trim()).filter(Boolean) : DEF_VALORES
  const hayMvv = ver('mvv')
  // Estas secciones aparecen SIEMPRE (aunque estén vacías, se reserva el espacio).
  // El administrador las quita manualmente con el botón "ocultar" (visibilidad).
  const hayGaleria = ver('galeria')
  const hayDocumentos = ver('documentos')
  const hayClientes = ver('clientes')
  const hayServicios = (funciones.items || []).length > 0 && ver('servicios')
  const hayPasos = (pasos.items || []).length > 0 && ver('pasos')

  return (
    <div className="portada min-h-screen bg-white text-ink">
      <style>{`
        html { scroll-behavior: smooth; }
        section[id] { scroll-margin-top: 80px; }
        @keyframes flota { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
        @media (prefers-reduced-motion: reduce) {
          .animate-\\[flota_6s_ease-in-out_infinite\\], .animate-\\[flota_6s_ease-in-out_infinite_0\\.8s\\] { animation: none !important }
        }
        /* Encabezado translúcido (claro y oscuro). */
        .pt-header { background: rgba(255,255,255,.85); }
        /* Curva de transición bajo el hero: blanca en claro, oscura en oscuro. */
        .pt-wave { fill: #ffffff; }
        /* ---- MODO OSCURO elegante para la portada pública ---- */
        @media screen {
          html.movtek-dark .portada {
            background: radial-gradient(900px 500px at 85% -10%, rgba(var(--brand-500), .16), transparent 60%),
                        color-mix(in srgb, rgb(var(--brand-900)) 22%, #090b11) !important;
          }
          html.movtek-dark .pt-header {
            background: color-mix(in srgb, rgb(var(--brand-900)) 38%, rgba(9,11,16,.82));
            border-bottom-color: rgba(255,255,255,.08) !important;
          }
          /* Tarjetas y franjas: superficies oscuras tintadas con la marca. */
          html.movtek-dark .portada .bg-white { background-color: color-mix(in srgb, rgb(var(--brand-900)) 26%, #0e121b) !important; }
          html.movtek-dark .portada .bg-cloud { background-color: color-mix(in srgb, rgb(var(--brand-800)) 20%, #12161f) !important; }
          html.movtek-dark .portada .border-cloud-line { border-color: color-mix(in srgb, rgb(var(--brand-600)) 22%, #242a36) !important; }
          html.movtek-dark .portada .shadow-card { box-shadow: 0 10px 30px -18px rgba(0,0,0,.7) !important; }
          html.movtek-dark .portada .pt-wave { fill: color-mix(in srgb, rgb(var(--brand-900)) 22%, #090b11); }
        }
      `}</style>

      {/* Barra superior con la marca de la empresa */}
      <header className="pt-header sticky top-0 z-30 border-b border-cloud-line backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            {empresa.logo_url
              ? <span className="inline-flex items-center rounded-xl bg-white/95 px-2.5 py-1.5 shadow-sm ring-1 ring-black/5"><img src={empresa.logo_url} alt={nombre} className="h-8 w-auto object-contain" /></span>
              : <span className="font-display text-lg font-extrabold text-ink">{nombre}</span>}
          </div>
          <nav className="flex flex-wrap items-center gap-x-1 gap-y-1">
            {hayServicios && <NavLink id="servicios">Servicios</NavLink>}
            {hayMvv && <NavLink id="nosotros">Nosotros</NavLink>}
            {hayGaleria && <NavLink id="galeria" bp="lg:block">Galería</NavLink>}
            {hayDocumentos && <NavLink id="documentos" bp="lg:block">Documentos</NavLink>}
            {hayClientes && <NavLink id="clientes">Clientes</NavLink>}
            {hayContacto && <NavLink id="contacto" bp="sm:block">Contáctanos</NavLink>}
            <a href={ingresarHref} target="_blank" rel="noreferrer" className="btn-primary px-4 py-2 text-sm">Ingresar</a>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#070b14] text-white">
        <div className="pointer-events-none absolute -left-24 -top-28 h-[460px] w-[460px] rounded-full bg-brand-600 opacity-40 blur-[130px]" />
        <div className="pointer-events-none absolute -right-20 bottom-[-140px] h-[440px] w-[440px] rounded-full bg-mint-500 opacity-30 blur-[130px]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }} />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-5 sm:py-24 lg:grid-cols-2">
          <div className="min-w-0">
            {empresa.logo_url && (
              <div className="inline-flex items-center rounded-2xl bg-white/95 p-3 shadow-lg ring-1 ring-black/5">
                <img src={empresa.logo_url} alt={nombre} className="h-14 w-auto object-contain sm:h-16" />
              </div>
            )}
            <h1 className="mt-5 max-w-xl break-words font-display text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">
              {titulo}
            </h1>
            <p className="mt-3 max-w-xl font-display text-xl font-bold sm:text-2xl">
              <span className="bg-gradient-to-r from-brand-400 to-mint-500 bg-clip-text text-transparent">Transporte especial de pasajeros</span>
            </p>
            <p className="mt-5 max-w-xl whitespace-pre-line text-base text-white/70 sm:text-lg">
              {texto}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={ingresarHref} target="_blank" rel="noreferrer" className="btn-primary px-7 py-3.5 text-base">Ingresar a la plataforma</a>
              {cWa && (
                <a href={waLink} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-base font-semibold text-white transition hover:bg-white/10">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 018.413 3.488 11.82 11.82 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 001.515 5.26l-.999 3.648 3.973-1.042zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.521-.074-.149-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z"/></svg>
                  WhatsApp
                </a>
              )}
            </div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2">
              {CHIPS.map((c) => (
                <span key={c} className="inline-flex items-center gap-2 text-sm font-medium text-white/70">
                  <span className="text-mint-500">✓</span>{c}
                </span>
              ))}
            </div>
          </div>

          <Mockup dominio={dominio} />
        </div>

        <div className="relative">
          <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className="block h-10 w-full sm:h-16" aria-hidden="true">
            <path className="pt-wave" d="M0,40 C360,90 1080,0 1440,48 L1440,80 L0,80 Z" />
          </svg>
        </div>
      </section>

      {/* Servicios (bento) — editable por empresa desde "Contenido del sitio" */}
      {hayServicios && (
        <section id="servicios" className="border-t border-cloud-line">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <span className="pill bg-brand-50 text-brand-600">Lo que ofrecemos</span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{pick(funciones.titulo, DEF_FUNCIONES_EMP.titulo)}</h2>
            {pick(funciones.subtitulo, '') && <p className="mt-3 text-ink-soft">{funciones.subtitulo}</p>}
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(funciones.items || []).map((f, i) => (
              <div key={i} className="group relative flex flex-col overflow-hidden rounded-2xl border border-cloud-line bg-white p-6 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-glow">
                <span className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-brand-500/5 transition group-hover:bg-brand-500/10" />
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-mint-500 text-2xl shadow-glow">{f.ic}</div>
                <h3 className="mt-4 font-display text-lg font-bold text-ink">{f.t}</h3>
                <p className="mt-1.5 text-sm text-ink-soft">{f.d}</p>
              </div>
            ))}
          </div>
          </div>
        </section>
      )}

      {/* Cómo trabajamos — editable por empresa */}
      {hayPasos && (
        <section className="border-t border-cloud-line bg-cloud">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
            <div className="mx-auto max-w-2xl text-center">
              <span className="pill bg-mint-500/15 text-mint-600">En {(pasos.items || []).length} pasos</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{pick(pasos.titulo, DEF_PASOS_EMP.titulo)}</h2>
            </div>
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {(pasos.items || []).map((p, i) => (
                <div key={i} className="relative rounded-2xl border border-cloud-line bg-white p-7 shadow-card">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-ink font-display text-xl font-extrabold text-white">{i + 1}</div>
                  <h3 className="mt-4 font-display text-lg font-bold text-ink">{p.t}</h3>
                  <p className="mt-1.5 text-sm text-ink-soft">{p.d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Misión, visión y valores */}
      {hayMvv && (
        <section id="nosotros" className="border-t border-cloud-line">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <span className="pill bg-brand-50 text-brand-600">Nosotros</span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Quiénes somos</h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {mMision && (
              <div className="rounded-2xl border border-cloud-line bg-white p-7 shadow-card">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-mint-500 text-2xl shadow-glow">🎯</div>
                <h3 className="mt-4 font-display text-lg font-bold text-ink">Misión</h3>
                <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{mMision}</p>
              </div>
            )}
            {mVision && (
              <div className="rounded-2xl border border-cloud-line bg-white p-7 shadow-card">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-mint-500 text-2xl shadow-glow">🌅</div>
                <h3 className="mt-4 font-display text-lg font-bold text-ink">Visión</h3>
                <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{mVision}</p>
              </div>
            )}
          </div>
          {mValores.length > 0 && (
            <div className="mt-6 rounded-2xl border border-cloud-line bg-cloud p-7">
              <h3 className="font-display text-lg font-bold text-ink">Nuestros valores</h3>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {mValores.map((v, i) => (
                  <span key={i} className="inline-flex items-center gap-2 rounded-full border border-cloud-line bg-white px-4 py-2 text-sm font-semibold text-ink shadow-sm">
                    <span style={{ color: marca }}>✓</span>{v}
                  </span>
                ))}
              </div>
            </div>
          )}
          </div>
        </section>
      )}

      {/* Galería */}
      {hayGaleria && (
        <section id="galeria" className="border-t border-cloud-line bg-cloud">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <span className="pill bg-brand-50 text-brand-600">Galería</span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Nuestro trabajo en imágenes</h2>
          </div>
          {galeria.length > 0 ? (
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {galeria.map((m) => (
                <figure key={m.id} className="overflow-hidden rounded-2xl border border-cloud-line bg-white shadow-card">
                  {m.tipo === 'video'
                    ? <video src={m.url} controls className="h-56 w-full bg-black object-cover" />
                    : <img src={m.url} alt={m.titulo || ''} loading="lazy" className="h-56 w-full object-cover" />}
                  {m.titulo && <figcaption className="px-3 py-2 text-xs text-ink-soft">{m.titulo}</figcaption>}
                </figure>
              ))}
            </div>
          ) : <Vacio texto="Muy pronto compartiremos imágenes de nuestro servicio." />}
          </div>
        </section>
      )}

      {/* Documentos */}
      {hayDocumentos && (
        <section id="documentos" className="border-t border-cloud-line">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-5 sm:py-20">
            <div className="mx-auto max-w-2xl text-center">
              <span className="pill bg-mint-500/15 text-mint-600">Descargas</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Documentación</h2>
            </div>
            {documentos.length > 0 ? (
              <ul className="mt-10 grid gap-3 sm:grid-cols-2">
                {documentos.map((m) => (
                  <li key={m.id}>
                    <a href={m.url} target="_blank" rel="noreferrer"
                      className="flex items-center gap-3 rounded-2xl border border-cloud-line bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-glow">
                      <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-mint-500 text-xl text-white">📄</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{m.titulo || 'Documento'}</span>
                        <span className="text-xs font-semibold text-brand-600">Descargar</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : <Vacio texto="Pronto encontrarás aquí documentos para descargar." />}
          </div>
        </section>
      )}

      {/* Clientes / Aliados */}
      {hayClientes && (
        <section id="clientes" className="border-t border-cloud-line bg-cloud">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
            <div className="mx-auto max-w-2xl text-center">
              <span className="pill bg-brand-50 text-brand-600">Confían en nosotros</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Clientes y aliados</h2>
              <p className="mt-3 text-ink-soft">Empresas y entidades con las que trabajamos de la mano.</p>
            </div>
            {clientes.length > 0 ? (
              <div className="mt-12 flex flex-wrap items-center justify-center gap-5 sm:gap-6">
                {clientes.map((m) => (
                  <div key={m.id} title={m.titulo || ''}
                    className="group grid h-28 w-44 place-items-center rounded-2xl border border-cloud-line bg-white p-5 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
                    <img src={m.url} alt={m.titulo || 'Cliente'} loading="lazy"
                      className="max-h-16 max-w-full object-contain transition duration-300 group-hover:scale-105" />
                  </div>
                ))}
              </div>
            ) : <Vacio texto="Pronto mostraremos nuestros clientes y aliados." />}
          </div>
        </section>
      )}

      {/* Contacto */}
      {hayContacto && (
        <section id="contacto" className="border-t border-cloud-line">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
            <div className="mx-auto max-w-2xl text-center">
              <span className="pill bg-mint-500/15 text-mint-600">Estamos para ayudarte</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Contáctanos</h2>
              <p className="mt-3 text-ink-soft">¿Necesitas un servicio de transporte? Escríbenos y te atendemos con gusto.</p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-3">
              {cWa && (
                <a href={waLink} target="_blank" rel="noreferrer"
                  className="group flex flex-col items-center rounded-2xl border border-cloud-line bg-white p-7 text-center shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#25D366] text-white shadow-md">
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 018.413 3.488 11.82 11.82 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 001.515 5.26l-.999 3.648 3.973-1.042zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.521-.074-.149-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z"/></svg>
                  </span>
                  <h3 className="mt-4 font-display text-lg font-bold text-ink">WhatsApp</h3>
                  <p className="mt-2 text-sm font-bold text-brand-600">{cWa}</p>
                </a>
              )}
              {cCorreo && (
                <a href={`mailto:${cCorreo}`}
                  className="group flex flex-col items-center rounded-2xl border border-cloud-line bg-white p-7 text-center shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-mint-500 text-white shadow-md">
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>
                  </span>
                  <h3 className="mt-4 font-display text-lg font-bold text-ink">Correo</h3>
                  <p className="mt-2 break-all text-sm font-bold text-brand-600">{cCorreo}</p>
                </a>
              )}
              {cTel && (
                <a href={telLink}
                  className="group flex flex-col items-center rounded-2xl border border-cloud-line bg-white p-7 text-center shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-white shadow-md">
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                  </span>
                  <h3 className="mt-4 font-display text-lg font-bold text-ink">Teléfono</h3>
                  <p className="mt-2 text-sm font-bold text-brand-600">{cTel}</p>
                </a>
              )}
            </div>
            {(cDireccion || cCiudad || cHorario) && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-ink-soft">
                {(cDireccion || cCiudad) && <span className="inline-flex items-center gap-2">📍 {[cDireccion, cCiudad].filter(Boolean).join(', ')}</span>}
                {cHorario && <span className="inline-flex items-center gap-2">🕐 {cHorario}</span>}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Pie */}
      <footer className="border-t border-cloud-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-4 py-10 sm:px-5">
          {empresa.logo_url
            ? <img src={empresa.logo_url} alt={nombre} className="h-8 w-auto object-contain" />
            : <span className="font-display text-base font-extrabold text-ink">{nombre}</span>}
          <p className="text-xs text-ink-faint">© {new Date().getFullYear()} {nombre}</p>
          <div className="mt-2 flex items-center gap-2 text-xs text-ink-faint">
            <span>con tecnología de</span>
            <img src={movtekLogo} alt="Movtek" className="h-5 w-auto object-contain opacity-80" />
          </div>
        </div>
      </footer>

      <TemaSwitch />
    </div>
  )
}
