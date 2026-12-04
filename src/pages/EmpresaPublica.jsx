import { useEffect, useState } from 'react'
import { getEmpresaPorSlug, getSiteContent, listSiteMedia } from '../lib/db'
import { SLUG_EMPRESA, BASENAME } from '../lib/baseUrl'
import { applyTheme } from '../lib/theme'
import { setSEO } from '../lib/seo'
import { useEmpresa } from '../context/EmpresaContext'
import movtekLogo from '../assets/movtek-logo.webp'

// Portada pública de una empresa (su subdominio: laempresa.movtek.co, sin sesión).
// Muestra su marca, descripción, galería y documentos editables desde "Contenido del sitio",
// con un botón para ingresar. Si no hay contenido, se ve una portada sencilla igual de válida.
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
  const [galeria, setGaleria] = useState([])
  const [documentos, setDocumentos] = useState([])
  const [clientes, setClientes] = useState([])

  useEffect(() => {
    let vivo = true
    getEmpresaPorSlug(slug).then((e) => {
      if (!vivo) return
      setEmpresa(e || null)
      if (e?.color_primario) applyTheme({ primary: e.color_primario, accent: e.color_acento })
      if (e) entrarAEmpresa?.(e)   // deja fijada la empresa para que el login sea el suyo
      if (e?.id) {
        getSiteContent(e.id).then((c) => { if (vivo) { setDesc(c?.descripcion || {}); setContacto(c?.contacto || {}); setMvv(c?.mvv || {}); setVis(c?.visibilidad || {}) } }).catch(() => {})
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
  const texto = (desc.texto || '').trim() || 'Transporte especial de pasajeros. Ingresa con tu usuario para gestionar tu operación: FUEC, preoperacionales y flota.'

  // ¿La empresa dejó visible esta sección? (por defecto sí, salvo que la oculte)
  const ver = (sec) => vis[sec] !== false

  // Datos de contacto (solo se muestran los que la empresa haya cargado).
  const val = (s) => (s == null ? '' : String(s).trim())
  const cWa = val(contacto.whatsapp), cCorreo = val(contacto.correo), cTel = val(contacto.telefono)
  const cCiudad = val(contacto.ciudad), cHorario = val(contacto.horario)
  const waLink = cWa ? `https://wa.me/${cWa.replace(/\D/g, '')}` : ''
  const telLink = cTel ? `tel:${cTel.replace(/[^\d+]/g, '')}` : ''
  const hayContacto = !!(cWa || cCorreo || cTel || cCiudad || cHorario) && ver('contacto')
  const marca = empresa.color_primario || '#16a34a'

  // Misión, visión y valores (solo se muestran si tienen contenido).
  const mMision = val(mvv.mision), mVision = val(mvv.vision)
  const mValores = val(mvv.valores).split('\n').map((s) => s.trim()).filter(Boolean)
  const hayMvv = !!(mMision || mVision || mValores.length) && ver('mvv')
  const hayGaleria = galeria.length > 0 && ver('galeria')
  const hayDocumentos = documentos.length > 0 && ver('documentos')
  const hayClientes = clientes.length > 0 && ver('clientes')

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* Barra superior con la marca de la empresa */}
      <header className="sticky top-0 z-30 border-b border-cloud-line bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            {empresa.logo_url
              ? <img src={empresa.logo_url} alt={nombre} className="h-9 w-auto object-contain" />
              : <span className="font-display text-lg font-extrabold text-ink">{nombre}</span>}
          </div>
          <nav className="flex flex-wrap items-center gap-x-1 gap-y-1">
            {hayMvv && <a href="#nosotros" className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-soft hover:text-ink">Nosotros</a>}
            {hayClientes && <a href="#clientes" className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-soft hover:text-ink">Clientes</a>}
            {hayGaleria && <a href="#galeria" className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-soft hover:text-ink">Galería</a>}
            {hayDocumentos && <a href="#documentos" className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-soft hover:text-ink">Documentación</a>}
            {hayContacto && <a href="#contacto" className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-soft hover:text-ink">Contáctanos</a>}
            <a href={ingresarHref} target="_blank" rel="noreferrer" className="btn-primary px-4 py-2 text-sm">Ingresar</a>
          </nav>
        </div>
      </header>

      {/* Portada */}
      <section className="relative overflow-hidden bg-[#070b14] text-white">
        <div className="pointer-events-none absolute -left-24 -top-28 h-[420px] w-[420px] rounded-full opacity-40 blur-[130px]"
          style={{ background: empresa.color_primario || '#16a34a' }} />
        <div className="pointer-events-none absolute -right-20 bottom-[-140px] h-[380px] w-[380px] rounded-full bg-mint-500 opacity-25 blur-[130px]" />
        <div className="relative mx-auto max-w-5xl px-4 py-16 text-center sm:px-5 sm:py-24">
          {empresa.logo_url && (
            <img src={empresa.logo_url} alt={nombre} className="mx-auto mb-8 h-20 w-auto object-contain drop-shadow" />
          )}
          <h1 className="mx-auto max-w-3xl font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">{titulo}</h1>
          <p className="mx-auto mt-5 max-w-2xl whitespace-pre-line text-base text-white/75 sm:text-lg">{texto}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href={ingresarHref} target="_blank" rel="noreferrer" className="btn-primary px-7 py-3.5 text-base">Ingresar a la plataforma</a>
          </div>
        </div>
        <div className="relative">
          <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className="block h-10 w-full sm:h-16" aria-hidden="true">
            <path fill="#ffffff" d="M0,40 C360,90 1080,0 1440,48 L1440,80 L0,80 Z" />
          </svg>
        </div>
      </section>

      {/* Misión, visión y valores */}
      {hayMvv && (
        <section id="nosotros" className="mx-auto max-w-5xl px-4 py-14 sm:px-5 sm:py-20">
          <h2 className="text-center font-display text-3xl font-extrabold tracking-tight">Nosotros</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {mMision && (
              <div className="rounded-2xl border border-cloud-line bg-white p-7 shadow-card">
                <div className="grid h-12 w-12 place-items-center rounded-xl text-2xl text-white" style={{ background: marca }}>🎯</div>
                <h3 className="mt-4 font-display text-lg font-bold text-ink">Misión</h3>
                <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{mMision}</p>
              </div>
            )}
            {mVision && (
              <div className="rounded-2xl border border-cloud-line bg-white p-7 shadow-card">
                <div className="grid h-12 w-12 place-items-center rounded-xl text-2xl text-white" style={{ background: marca }}>🌅</div>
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
                    <span style={{ color: marca }}>✓</span>{v}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Galería */}
      {hayGaleria && (
        <section id="galeria" className="mx-auto max-w-5xl px-4 py-14 sm:px-5 sm:py-20">
          <h2 className="text-center font-display text-3xl font-extrabold tracking-tight">Galería</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

      {/* Documentos */}
      {hayDocumentos && (
        <section id="documentos" className="border-y border-cloud-line bg-cloud/40">
          <div className="mx-auto max-w-3xl px-4 py-14 sm:px-5 sm:py-16">
            <h2 className="text-center font-display text-3xl font-extrabold tracking-tight">Documentación</h2>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {documentos.map((m) => (
                <li key={m.id}>
                  <a href={m.url} target="_blank" rel="noreferrer"
                    className="flex items-center gap-3 rounded-2xl border border-cloud-line bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-glow">
                    <span className="grid h-11 w-11 flex-none place-items-center rounded-xl text-xl text-white"
                      style={{ background: empresa.color_primario || '#16a34a' }}>📄</span>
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

      {/* Contacto (solo si la empresa cargó algún dato) */}
      {hayContacto && (
        <section id="contacto" className="mx-auto max-w-5xl px-4 py-14 sm:px-5 sm:py-20">
          <h2 className="text-center font-display text-3xl font-extrabold tracking-tight">Contáctanos</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-3">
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
                <span className="grid h-14 w-14 place-items-center rounded-2xl text-white shadow-md" style={{ background: marca }}>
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
          {(cCiudad || cHorario) && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-ink-soft">
              {cCiudad && <span className="inline-flex items-center gap-2">📍 {cCiudad}</span>}
              {cHorario && <span className="inline-flex items-center gap-2">🕐 {cHorario}</span>}
            </div>
          )}
          {cWa && (
            <div className="mt-10 flex justify-center">
              <a href={waLink} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-7 py-3.5 text-base font-bold text-white shadow-lg transition hover:brightness-95">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 018.413 3.488 11.82 11.82 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 001.515 5.26l-.999 3.648 3.973-1.042zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.521-.074-.149-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z"/></svg>
                Escríbenos por WhatsApp
              </a>
            </div>
          )}
        </section>
      )}

      {/* Clientes / Aliados (al final, antes del pie) */}
      {hayClientes && (
        <section id="clientes" className="border-t border-cloud-line bg-gradient-to-b from-white to-cloud/50">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-5 sm:py-20">
            <div className="mx-auto max-w-xl text-center">
              <span className="inline-block rounded-full px-3.5 py-1 text-xs font-bold uppercase tracking-wide"
                style={{ background: `${marca}1a`, color: marca }}>Confían en nosotros</span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Clientes y aliados</h2>
              <p className="mt-3 text-sm text-ink-soft sm:text-base">Empresas y entidades con las que trabajamos de la mano.</p>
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

      {/* Pie */}
      <footer className="border-t border-cloud-line bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-2 px-4 py-8 sm:px-5">
          <p className="text-xs text-ink-faint">{nombre} · con tecnología de</p>
          <img src={movtekLogo} alt="Movtek" className="h-6 w-auto object-contain opacity-80" />
        </div>
      </footer>
    </div>
  )
}
