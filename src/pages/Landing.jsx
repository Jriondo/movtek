import { useEffect, useState } from 'react'
import { listEmpresasPublicas, getSiteContent, listSiteMedia } from '../lib/db'
import { linkEmpresa } from '../lib/baseUrl'
import { DEF_HERO, DEF_CONTACTO, DEF_FUNCIONES, DEF_PASOS, DEF_CTA, pick } from '../lib/contenidoDefaults'
import { setSEO } from '../lib/seo'
import movtekLogo from '../assets/movtek-logo.webp'
import SelectorTemaFlotante from '../components/SelectorTemaFlotante'

// Página pública de Movtek (movtek.co, sin subdominio y sin sesión).
// Lee las empresas (función pública) para mostrar sus logos y enviar a cada
// una a su propio subdominio. Los textos se pueden editar desde "Contenido del sitio".

// En el "bento" de funciones, la 1.ª y la penúltima tarjeta van más anchas.
const spanFuncion = (i, total) => (i === 0 || i === total - 2 ? 'lg:col-span-2' : '')

const CHIPS = ['FUEC con QR', '100% en la nube', 'Tu marca, tu dominio', 'Funciona en el celular']

// Mini "mockup" del sistema (solo CSS/SVG), para que el hero se sienta real y profesional.
function Mockup() {
  return (
    <div className="relative mx-auto w-full max-w-md lg:mx-0">
      {/* Tarjeta principal: un vistazo a la plataforma */}
      <div className="animate-[flota_6s_ease-in-out_infinite] rounded-3xl border border-white/10 bg-white/95 p-4 shadow-2xl backdrop-blur">
        <div className="flex items-center gap-2 border-b border-cloud-line pb-3">
          <span className="h-2.5 w-2.5 rounded-full bg-coral-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-mint-500" />
          <span className="ml-2 text-xs font-bold text-ink-soft">tu-empresa.movtek.co</span>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <div>
            <p className="font-display text-sm font-extrabold text-ink">Preoperacional de hoy</p>
            <p className="text-[11px] text-ink-faint">Vehículo PBA-471 · Conductor en ruta</p>
          </div>
          <span className="rounded-full bg-mint-500/15 px-2.5 py-1 text-[11px] font-bold text-mint-600">Al día</span>
        </div>
        <div className="mt-3 space-y-2">
          {['Frenos y luces', 'Llantas y presión', 'Niveles y fugas', 'Documentos vigentes'].map((x) => (
            <div key={x} className="flex items-center gap-2 rounded-xl bg-cloud px-3 py-2">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-mint-500 text-[11px] font-bold text-white">✓</span>
              <span className="text-xs font-semibold text-ink">{x}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 h-9 rounded-xl bg-brand-500 shadow-glow" />
      </div>

      {/* Tarjeta flotante: FUEC con QR verificado */}
      <div className="absolute -bottom-6 -left-4 w-44 animate-[flota_6s_ease-in-out_infinite_0.8s] rounded-2xl border border-cloud-line bg-white p-3 shadow-2xl sm:-left-10">
        <div className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" className="h-9 w-9 flex-none text-ink" aria-hidden="true">
            <path fill="currentColor" d="M3 3h8v8H3V3m2 2v4h4V5H5m8-2h8v8h-8V3m2 2v4h4V5h-4M3 13h8v8H3v-8m2 2v4h4v-4H5m13-2h3v2h-3v-2m0 3h2v2h-2v-2m-3 0h2v2h-2v-2m3 3h3v3h-3v-3m-3 0h2v3h-2v-3Z" />
          </svg>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-ink">FUEC verificado</p>
            <p className="text-[10px] font-semibold text-mint-600">✓ Válido por QR</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Landing() {
  const [empresas, setEmpresas] = useState([])
  const [hero, setHero] = useState(DEF_HERO)
  const [contacto, setContacto] = useState(DEF_CONTACTO)
  const [funciones, setFunciones] = useState(DEF_FUNCIONES)
  const [pasos, setPasos] = useState(DEF_PASOS)
  const [cta, setCta] = useState(DEF_CTA)
  const [mvv, setMvv] = useState({})
  const [vis, setVis] = useState({})
  const [galeria, setGaleria] = useState([])
  const [documentos, setDocumentos] = useState([])
  const [clientes, setClientes] = useState([])

  // SEO de la página principal de Movtek.
  useEffect(() => {
    setSEO({
      title: 'Movtek · Software para transporte especial de pasajeros',
      description: 'Plataforma para empresas de transporte especial en Colombia: FUEC en línea, preoperacionales, plan de rodamiento, mantenimiento y gestión de flota.',
      url: typeof window !== 'undefined' ? window.location.origin + '/' : undefined,
    })
  }, [])

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const data = await listEmpresasPublicas()
        if (vivo) setEmpresas(data || [])
      } catch { /* vista pública: si falla, se muestra vacío */ }
    })()
    ;(async () => {
      try {
        const c = await getSiteContent(null)
        if (!vivo) return
        if (c?.hero) setHero({ ...DEF_HERO, ...c.hero })
        if (c?.contacto) setContacto({ ...DEF_CONTACTO, ...c.contacto })
        if (c?.funciones?.items?.length) setFunciones({ ...DEF_FUNCIONES, ...c.funciones })
        if (c?.pasos?.items?.length) setPasos({ ...DEF_PASOS, ...c.pasos })
        if (c?.cta) setCta({ ...DEF_CTA, ...c.cta })
        if (c?.mvv) setMvv(c.mvv)
        if (c?.visibilidad) setVis(c.visibilidad)
      } catch { /* si falla, quedan los valores por defecto */ }
    })()
    ;(async () => {
      try {
        const [g, d, cl] = await Promise.all([
          listSiteMedia({ empresaId: null, seccion: 'galeria' }),
          listSiteMedia({ empresaId: null, seccion: 'documento' }),
          listSiteMedia({ empresaId: null, seccion: 'clientes' }),
        ])
        if (!vivo) return
        setGaleria(g || [])
        setDocumentos(d || [])
        setClientes(cl || [])
      } catch { /* sin medios: no se muestran esas secciones */ }
    })()
    return () => { vivo = false }
  }, [])

  // Enlaces de contacto derivados de los datos editables.
  const waNum = pick(contacto.whatsapp, DEF_CONTACTO.whatsapp).replace(/\D/g, '')
  const waLink = `https://wa.me/${waNum}`
  const telLink = `tel:${pick(contacto.telefono, DEF_CONTACTO.telefono).replace(/[^\d+]/g, '')}`
  const correo = pick(contacto.correo, DEF_CONTACTO.correo)

  // ¿Está visible esta sección? (por defecto sí, salvo que se oculte desde "Contenido del sitio")
  const ver = (sec) => vis[sec] !== false

  // Misión, visión y valores (solo se muestran si hay contenido).
  const mMision = (mvv.mision || '').trim(), mVision = (mvv.vision || '').trim()
  const mValores = (mvv.valores || '').split('\n').map((s) => s.trim()).filter(Boolean)
  const hayMvv = !!(mMision || mVision || mValores.length) && ver('mvv')
  const hayGaleria = galeria.length > 0 && ver('galeria')
  const hayDocumentos = documentos.length > 0 && ver('documentos')
  const hayClientes = clientes.length > 0 && ver('clientes')

  // Para la franja en movimiento necesitamos al menos unas pocas; la duplicamos para que corra sin cortes.
  const marquee = empresas.length ? [...empresas, ...empresas] : []

  return (
    <div className="pub-tema min-h-screen bg-white text-ink">
      <SelectorTemaFlotante />
      <style>{`
        html { scroll-behavior: smooth; }
        @keyframes flota { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
        @keyframes corre { from { transform: translateX(0) } to { transform: translateX(-50%) } }
        @media (prefers-reduced-motion: reduce) {
          .animate-\\[flota_6s_ease-in-out_infinite\\], .animate-\\[flota_6s_ease-in-out_infinite_0\\.8s\\], .marquee-track { animation: none !important }
        }
      `}</style>

      {/* Barra superior */}
      <header className="sticky top-0 z-30 border-b border-cloud-line bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-5">
          <img src={movtekLogo} alt="Movtek" className="logo-movtek h-9 w-auto object-contain" />
          <nav className="flex items-center gap-1 sm:gap-2">
            <a href="#funciones" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft hover:text-ink md:block">Funciones</a>
            <a href="#como" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft hover:text-ink md:block">Cómo funciona</a>
            <a href="#empresas" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft hover:text-ink sm:block">Empresas</a>
            <a href="#contacto" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-soft hover:text-ink md:block">Contacto</a>
            <a href="/directorio" target="_blank" rel="noreferrer" className="hidden rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-bold text-brand-600 transition hover:bg-brand-100 sm:inline-flex">Ingresa a tu empresa</a>
            <a href="/login" target="_blank" rel="noreferrer" className="btn-primary px-4 py-2 text-sm">Ingresar</a>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#070b14] text-white">
        {/* Resplandores de marca */}
        <div className="pointer-events-none absolute -left-24 -top-28 h-[460px] w-[460px] rounded-full bg-brand-600 opacity-40 blur-[130px]" />
        <div className="pointer-events-none absolute -right-20 bottom-[-140px] h-[440px] w-[440px] rounded-full bg-mint-500 opacity-30 blur-[130px]" />
        {/* Rejilla sutil */}
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }} />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-5 sm:py-24 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white/80">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint-500" />
              {pick(hero.badge, DEF_HERO.badge)}
            </span>
            <h1 className="mt-5 max-w-xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              {pick(hero.titulo, DEF_HERO.titulo)}{' '}
              <span className="bg-gradient-to-r from-brand-400 to-mint-500 bg-clip-text text-transparent">{pick(hero.destacado, DEF_HERO.destacado)}</span>
            </h1>
            <p className="mt-5 max-w-xl whitespace-pre-line text-base text-white/70 sm:text-lg">
              {pick(hero.subtitulo, DEF_HERO.subtitulo)}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="/directorio" target="_blank" rel="noreferrer" className="btn-primary px-6 py-3 text-base">{pick(hero.btn1, DEF_HERO.btn1)}</a>
              <a href="/login" target="_blank" rel="noreferrer" className="rounded-xl border border-white/20 bg-white/5 px-6 py-3 text-base font-semibold text-white transition hover:bg-white/10">
                {pick(hero.btn2, DEF_HERO.btn2)}
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2">
              {CHIPS.map((c) => (
                <span key={c} className="inline-flex items-center gap-2 text-sm font-medium text-white/70">
                  <span className="text-mint-500">✓</span>{c}
                </span>
              ))}
            </div>
          </div>

          <Mockup />
        </div>

        {/* Curva de transición al blanco */}
        <div className="relative">
          <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className="block h-10 w-full sm:h-16" aria-hidden="true">
            <path fill="#ffffff" d="M0,40 C360,90 1080,0 1440,48 L1440,80 L0,80 Z" />
          </svg>
        </div>
      </section>

      {/* Franja de empresas en movimiento */}
      {marquee.length > 0 && (
        <section className="border-b border-cloud-line bg-white py-8">
          <p className="mb-5 text-center text-xs font-bold uppercase tracking-wider text-ink-faint">Empresas que ya ruedan con Movtek</p>
          <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
            <div className="marquee-track flex w-max items-center gap-10 px-5 animate-[corre_32s_linear_infinite]">
              {marquee.map((e, i) => (
                <a key={`${e.id}-${i}`} href={linkEmpresa(e.slug)} title={e.nombre}
                  className="flex h-12 flex-none items-center opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0">
                  {e.logo_url
                    ? <img src={e.logo_url} alt={e.nombre} className="max-h-12 w-auto object-contain" />
                    : <span className="font-display text-lg font-extrabold text-ink-soft">{e.nombre}</span>}
                </a>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Funciones (bento) */}
      <section id="funciones" className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <span className="pill bg-brand-50 text-brand-600">Todo integrado</span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{pick(funciones.titulo, DEF_FUNCIONES.titulo)}</h2>
          <p className="mt-3 text-ink-soft">{pick(funciones.subtitulo, DEF_FUNCIONES.subtitulo)}</p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {(funciones.items || []).map((f, i, arr) => (
            <div key={i} className={`group relative overflow-hidden rounded-2xl border border-cloud-line bg-white p-6 shadow-card transition duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-glow ${spanFuncion(i, arr.length)}`}>
              <span className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-brand-500/5 transition group-hover:bg-brand-500/10" />
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-mint-500 text-2xl shadow-glow">{f.ic}</div>
              <h3 className="mt-4 font-display text-lg font-bold text-ink">{f.t}</h3>
              <p className="mt-1.5 text-sm text-ink-soft">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Cómo funciona */}
      <section id="como" className="border-y border-cloud-line bg-cloud/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <span className="pill bg-mint-500/15 text-mint-600">En {(pasos.items || []).length} pasos</span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{pick(pasos.titulo, DEF_PASOS.titulo)}</h2>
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

      {/* Misión, visión y valores (editable desde "Contenido del sitio") */}
      {hayMvv && (
        <section id="nosotros" className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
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
            <div className="mt-6 rounded-2xl border border-cloud-line bg-cloud/40 p-7">
              <h3 className="font-display text-lg font-bold text-ink">Nuestros valores</h3>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {mValores.map((v, i) => (
                  <span key={i} className="inline-flex items-center gap-2 rounded-full border border-cloud-line bg-white px-4 py-2 text-sm font-semibold text-ink shadow-sm">
                    <span className="text-mint-600">✓</span>{v}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Entra a tu empresa + llamado final (una sola sección) */}
      <section id="empresas" className="px-4 py-16 sm:px-5 sm:py-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[#070b14] px-6 py-16 text-center text-white sm:px-10 sm:py-20">
          <div className="pointer-events-none absolute -left-16 -top-16 h-72 w-72 rounded-full bg-brand-600 opacity-40 blur-[110px]" />
          <div className="pointer-events-none absolute -right-16 -bottom-16 h-72 w-72 rounded-full bg-mint-500 opacity-30 blur-[110px]" />
          <span className="relative inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-white/80">Acceso por empresa</span>
          <h2 className="relative mt-5 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{pick(cta.titulo, DEF_CTA.titulo)}</h2>
          <p className="relative mx-auto mt-3 max-w-xl whitespace-pre-line text-white/70">
            {pick(cta.texto, DEF_CTA.texto)}
          </p>
          <div className="relative mt-8 flex flex-wrap justify-center gap-3">
            <a href="/directorio" target="_blank" rel="noreferrer" className="btn-primary inline-flex items-center gap-2 px-7 py-3.5 text-base">
              Ingresa a tu empresa
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </a>
            <a href="/login" target="_blank" rel="noreferrer" className="rounded-xl border border-white/20 bg-white/5 px-6 py-3.5 text-base font-semibold text-white transition hover:bg-white/10">Ingresar</a>
          </div>
        </div>
      </section>

      {/* Galería de fotos y videos (editable desde "Contenido del sitio") */}
      {hayGaleria && (
        <section id="galeria" className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <span className="pill bg-brand-50 text-brand-600">Galería</span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Nuestro trabajo en imágenes</h2>
          </div>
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
        </section>
      )}

      {/* Documentos descargables (editable desde "Contenido del sitio") */}
      {hayDocumentos && (
        <section id="documentos" className="border-y border-cloud-line bg-cloud/40">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-5 sm:py-20">
            <div className="mx-auto max-w-2xl text-center">
              <span className="pill bg-mint-500/15 text-mint-600">Descargas</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Documentación</h2>
            </div>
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
          </div>
        </section>
      )}

      {/* Clientes y aliados (logos, editable desde "Contenido del sitio") */}
      {hayClientes && (
        <section id="clientes" className="bg-gradient-to-b from-white to-cloud/50">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
            <div className="mx-auto max-w-2xl text-center">
              <span className="pill bg-brand-50 text-brand-600">Confían en nosotros</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Clientes y aliados</h2>
              <p className="mt-3 text-ink-soft">Empresas y entidades con las que trabajamos de la mano.</p>
            </div>
            <div className="mt-12 flex flex-wrap items-center justify-center gap-5 sm:gap-6">
              {clientes.map((m) => (
                <div key={m.id} title={m.titulo || ''}
                  className="group grid h-28 w-44 place-items-center rounded-2xl border border-cloud-line bg-white p-5 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
                  <img src={m.url} alt={m.titulo || 'Cliente'} loading="lazy"
                    className="max-h-16 max-w-full object-contain transition duration-300 group-hover:scale-105" />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Comunícate con nosotros (datos editables desde "Contenido del sitio") */}
      <section id="contacto" className="border-t border-cloud-line bg-cloud/40">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-5 sm:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <span className="pill bg-mint-500/15 text-mint-600">Estamos para ayudarte</span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Comunícate con nosotros</h2>
            <p className="mt-3 text-ink-soft">¿Tienes dudas o quieres que tu empresa entre a Movtek? Escríbenos y te atendemos con gusto.</p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-3">
            {/* WhatsApp */}
            <a href={waLink} target="_blank" rel="noreferrer"
              className="group flex flex-col items-center rounded-2xl border border-cloud-line bg-white p-7 text-center shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#25D366] text-white shadow-md">
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 018.413 3.488 11.82 11.82 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 001.515 5.26l-.999 3.648 3.973-1.042zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.521-.074-.149-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z"/></svg>
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-ink">WhatsApp</h3>
              <p className="mt-1 text-sm text-ink-soft">Escríbenos directo</p>
              <p className="mt-2 text-sm font-bold text-brand-600">{pick(contacto.whatsapp, DEF_CONTACTO.whatsapp)}</p>
            </a>

            {/* Correo */}
            <a href={`mailto:${correo}`}
              className="group flex flex-col items-center rounded-2xl border border-cloud-line bg-white p-7 text-center shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-mint-500 text-white shadow-md">
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-ink">Correo</h3>
              <p className="mt-1 text-sm text-ink-soft">Cuéntanos qué necesitas</p>
              <p className="mt-2 break-all text-sm font-bold text-brand-600">{correo}</p>
            </a>

            {/* Teléfono */}
            <a href={telLink}
              className="group flex flex-col items-center rounded-2xl border border-cloud-line bg-white p-7 text-center shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-glow">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink text-white shadow-md">
                <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-ink">Teléfono</h3>
              <p className="mt-1 text-sm text-ink-soft">Llámanos en horario de oficina</p>
              <p className="mt-2 text-sm font-bold text-brand-600">{pick(contacto.telefono, DEF_CONTACTO.telefono)}</p>
            </a>
          </div>

          {/* Ciudad y horario */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-2">📍 {pick(contacto.ciudad, DEF_CONTACTO.ciudad)}</span>
            <span className="inline-flex items-center gap-2">🕐 {pick(contacto.horario, DEF_CONTACTO.horario)}</span>
          </div>

          {/* Botón grande de WhatsApp */}
          <div className="mt-10 flex justify-center">
            <a href={waLink} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-7 py-3.5 text-base font-bold text-white shadow-lg transition hover:brightness-95">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 018.413 3.488 11.82 11.82 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 001.515 5.26l-.999 3.648 3.973-1.042zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.521-.074-.149-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z"/></svg>
              Escríbenos por WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* Pie */}
      <footer className="border-t border-cloud-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-10 sm:flex-row sm:px-5">
          <div className="flex flex-col items-center gap-2 sm:items-start">
            <img src={movtekLogo} alt="Movtek" className="logo-movtek h-7 w-auto object-contain" />
            <p className="text-xs text-ink-faint">Software para transporte especial de pasajeros.</p>
          </div>
          <div className="flex items-center gap-5 text-sm font-semibold text-ink-soft">
            <a href="#funciones" className="hover:text-ink">Funciones</a>
            <a href="#empresas" className="hover:text-ink">Empresas</a>
            <a href="#contacto" className="hover:text-ink">Contacto</a>
            <a href="/login" target="_blank" rel="noreferrer" className="hover:text-ink">Ingresar</a>
          </div>
        </div>
        <div className="border-t border-cloud-line">
          <p className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-ink-faint sm:px-5">© {new Date().getFullYear()} Movtek · movtek.co</p>
        </div>
      </footer>
    </div>
  )
}
