import { useEffect, useMemo, useState } from 'react'
import { listEmpresasPublicas } from '../lib/db'
import { linkEmpresa } from '../lib/baseUrl'
import movtekLogo from '../assets/movtek-logo.webp'
import SelectorTemaFlotante from '../components/SelectorTemaFlotante'

// Directorio público de empresas: se abre en otra pestaña desde la página principal.
// Muestra el logo de cada empresa; al tocarlo, lleva a su propia plataforma (subdominio).

function TarjetaEmpresa({ e }) {
  const [err, setErr] = useState(false)
  const color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(e.color_primario || '') ? e.color_primario : '#16a34a'
  const inicial = (e.nombre || '?').trim()[0]?.toUpperCase() || '?'
  return (
    <a
      href={linkEmpresa(e.slug)}
      target="_blank"
      rel="noreferrer"
      title={`Entrar a ${e.nombre}`}
      className="group relative flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-cloud-line bg-white p-6 shadow-card transition duration-300 hover:-translate-y-1.5 hover:border-brand-300 hover:shadow-glow"
    >
      <span className="pointer-events-none absolute inset-x-0 -top-10 h-20 bg-gradient-to-b from-brand-500/10 to-transparent opacity-0 transition group-hover:opacity-100" />
      <div className="logo-claro grid h-24 w-full place-items-center overflow-hidden rounded-xl bg-white">
        {e.logo_url && !err ? (
          <img src={e.logo_url} alt={e.nombre} onError={() => setErr(true)} className="max-h-24 w-auto max-w-full object-contain transition duration-300 group-hover:scale-105" />
        ) : (
          <div className="grid h-16 w-16 place-items-center rounded-2xl font-display text-2xl font-extrabold text-white shadow-md" style={{ background: color }}>{inicial}</div>
        )}
      </div>
      <div className="line-clamp-2 text-center text-sm font-bold text-ink">{e.nombre}</div>
    </a>
  )
}

export default function Directorio() {
  const [empresas, setEmpresas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    document.title = 'Empresas · Movtek'
    let vivo = true
    ;(async () => {
      try {
        const data = await listEmpresasPublicas()
        if (!vivo) return
        setEmpresas(data || [])
      } catch { /* vista pública */ }
      if (vivo) setCargando(false)
    })()
    return () => { vivo = false }
  }, [])

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return empresas
    return empresas.filter((e) => (e.nombre || '').toLowerCase().includes(t) || (e.slug || '').toLowerCase().includes(t))
  }, [empresas, q])

  return (
    <div className="pub-tema relative min-h-screen overflow-hidden bg-gradient-to-b from-white via-cloud/40 to-brand-50/50 text-ink">
      <SelectorTemaFlotante />
      {/* Fondo decorativo: resplandores de marca + puntitos sutiles */}
      <div className="pointer-events-none absolute -left-32 -top-32 h-[460px] w-[460px] rounded-full bg-brand-500/15 blur-[130px]" />
      <div className="pointer-events-none absolute -right-28 top-32 h-[420px] w-[420px] rounded-full bg-mint-500/15 blur-[130px]" />
      <div className="pointer-events-none absolute bottom-0 left-1/2 h-[360px] w-[620px] -translate-x-1/2 rounded-full bg-brand-400/10 blur-[130px]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.035]" style={{ backgroundImage: 'radial-gradient(#1a1830 1px, transparent 1px)', backgroundSize: '22px 22px' }} />

      {/* Barra superior con marca Movtek */}
      <header className="sticky top-0 z-20 border-b border-cloud-line/70 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-5">
          <a href="/"><img src={movtekLogo} alt="Movtek" className="logo-movtek h-9 w-auto object-contain" /></a>
          <a href="/" className="text-sm font-semibold text-ink-soft hover:text-ink">← Volver</a>
        </div>
      </header>

      <main className="relative mx-auto max-w-5xl px-4 py-12 sm:px-5 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <span className="pill bg-brand-50 text-brand-600">Directorio de empresas</span>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Ingresa a tu empresa</h1>
          <p className="mt-3 text-ink-soft">Busca o toca el <b>logo de tu empresa</b> para ir a su plataforma.</p>
          <div className="relative mx-auto mt-6 w-full max-w-md">
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-faint" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca tu empresa…" autoComplete="off"
              className="w-full rounded-xl border border-cloud-line bg-white py-3 pl-11 pr-4 text-sm outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-100" />
          </div>
        </div>

        <div className="mt-12">
          {cargando ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-44 animate-pulse rounded-2xl border border-cloud-line bg-white" />)}
            </div>
          ) : filtradas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-cloud-line bg-white py-16 text-center text-ink-faint">
              {empresas.length === 0 ? 'Aún no hay empresas publicadas.' : 'No encontramos esa empresa.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {filtradas.map((e) => <TarjetaEmpresa key={e.id} e={e} />)}
            </div>
          )}
        </div>
      </main>

      <footer className="relative border-t border-cloud-line/70">
        <p className="mx-auto max-w-5xl px-4 py-6 text-center text-xs text-ink-faint sm:px-5">© {new Date().getFullYear()} Movtek · movtek.co</p>
      </footer>
    </div>
  )
}
