import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getEmpresaPorSlug, getSiteContent, listSiteMedia } from '../lib/db'
import { SLUG_EMPRESA } from '../lib/baseUrl'
import { applyTheme } from '../lib/theme'
import { useEmpresa } from '../context/EmpresaContext'
import movtekLogo from '../assets/movtek-logo.webp'

// Portada pública de una empresa (su subdominio: laempresa.movtek.co, sin sesión).
// Muestra su marca, descripción, galería y documentos editables desde "Contenido del sitio",
// con un botón para ingresar. Si no hay contenido, se ve una portada sencilla igual de válida.
export default function EmpresaPublica() {
  const slug = SLUG_EMPRESA
  const { entrarAEmpresa } = useEmpresa() || {}
  const [empresa, setEmpresa] = useState(undefined)
  const [desc, setDesc] = useState({})
  const [galeria, setGaleria] = useState([])
  const [documentos, setDocumentos] = useState([])

  useEffect(() => {
    let vivo = true
    getEmpresaPorSlug(slug).then((e) => {
      if (!vivo) return
      setEmpresa(e || null)
      if (e?.color_primario) applyTheme({ primary: e.color_primario, accent: e.color_acento })
      if (e) entrarAEmpresa?.(e)   // deja fijada la empresa para que el login sea el suyo
      if (e?.id) {
        getSiteContent(e.id).then((c) => vivo && setDesc(c?.descripcion || {})).catch(() => {})
        listSiteMedia({ empresaId: e.id, seccion: 'galeria' }).then((g) => vivo && setGaleria(g || [])).catch(() => {})
        listSiteMedia({ empresaId: e.id, seccion: 'documento' }).then((d) => vivo && setDocumentos(d || [])).catch(() => {})
      }
    }).catch(() => vivo && setEmpresa(null))
    return () => { vivo = false }
  }, [slug])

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

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* Barra superior con la marca de la empresa */}
      <header className="sticky top-0 z-30 border-b border-cloud-line bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            {empresa.logo_url
              ? <img src={empresa.logo_url} alt={nombre} className="h-9 w-auto object-contain" />
              : <span className="font-display text-lg font-extrabold text-ink">{nombre}</span>}
          </div>
          <Link to="/ingresar" className="btn-primary px-4 py-2 text-sm">Ingresar</Link>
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
            <Link to="/ingresar" className="btn-primary px-7 py-3.5 text-base">Ingresar a la plataforma</Link>
          </div>
        </div>
        <div className="relative">
          <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className="block h-10 w-full sm:h-16" aria-hidden="true">
            <path fill="#ffffff" d="M0,40 C360,90 1080,0 1440,48 L1440,80 L0,80 Z" />
          </svg>
        </div>
      </section>

      {/* Galería */}
      {galeria.length > 0 && (
        <section className="mx-auto max-w-5xl px-4 py-14 sm:px-5 sm:py-20">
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
      {documentos.length > 0 && (
        <section className="border-y border-cloud-line bg-cloud/40">
          <div className="mx-auto max-w-3xl px-4 py-14 sm:px-5 sm:py-16">
            <h2 className="text-center font-display text-3xl font-extrabold tracking-tight">Documentos</h2>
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

      {/* Llamado a ingresar */}
      <section className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-5 sm:py-20">
        <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">¿Ya tienes tu usuario?</h2>
        <p className="mx-auto mt-2 max-w-xl text-ink-soft">Ingresa para gestionar tu operación.</p>
        <div className="mt-6 flex justify-center">
          <Link to="/ingresar" className="btn-primary px-7 py-3.5 text-base">Ingresar</Link>
        </div>
      </section>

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
