import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { linkEmpresa } from '../lib/baseUrl'
import movtekLogo from '../assets/movtek-logo.webp'

// Página pública de Movtek (se muestra en movtek.co, sin subdominio y sin sesión).
// Lee las empresas desde Supabase (lectura anónima) para mostrar sus logos y
// enviar a cada una a su propio subdominio.

const esMaestra = (e) => !!(e && (e.es_maestra || e.id === 'movtek' || (e.nombre || '').toLowerCase() === 'movtek'))

const FUNCIONES = [
  { ic: '📄', t: 'FUEC electrónico', d: 'Genera, imprime y verifica por QR el Formato Único de Extracto del Contrato en segundos.' },
  { ic: '✅', t: 'Preoperacionales', d: 'Inspección diaria del vehículo desde el móvil, con evidencias y reportes automáticos.' },
  { ic: '🚐', t: 'Flota y mantenimiento', d: 'Vehículos, propietarios, plan de rodamiento y ficha de mantenimiento al día.' },
  { ic: '👥', t: 'Conductores y clientes', d: 'Base única de conductores, propietarios, transportadoras y clientes, sin duplicados.' },
  { ic: '📊', t: 'Reportes y cobros', d: 'Historial, reportes y control de cobros para tener el negocio bajo control.' },
  { ic: '📱', t: 'App instalable', d: 'Cada empresa con su marca: instálala en el celular como una app, sin tiendas.' },
]

function TarjetaEmpresa({ e }) {
  const [err, setErr] = useState(false)
  const color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(e.color_primario || '') ? e.color_primario : '#16a34a'
  const inicial = (e.nombre || '?').trim()[0]?.toUpperCase() || '?'
  return (
    <a
      href={linkEmpresa(e.slug)}
      className="group flex flex-col items-center gap-3 rounded-2xl border border-cloud-line bg-white p-5 shadow-card transition hover:-translate-y-1 hover:shadow-glow"
    >
      <div className="grid h-24 w-full place-items-center overflow-hidden rounded-xl bg-white">
        {e.logo_url && !err ? (
          <img src={e.logo_url} alt={e.nombre} onError={() => setErr(true)} className="max-h-24 w-auto max-w-full object-contain" />
        ) : (
          <div className="grid h-16 w-16 place-items-center rounded-2xl font-display text-2xl font-extrabold text-white" style={{ background: color }}>
            {inicial}
          </div>
        )}
      </div>
      <div className="text-center">
        <div className="line-clamp-2 text-sm font-semibold text-ink">{e.nombre}</div>
        <div className="mt-0.5 text-xs text-ink-faint group-hover:text-brand-500">{e.slug}.movtek.co →</div>
      </div>
    </a>
  )
}

export default function Landing() {
  const [empresas, setEmpresas] = useState([])
  const [cargando, setCargando] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    let vivo = true
    ;(async () => {
      if (!isSupabaseConfigured) { setCargando(false); return }
      try {
        const { data } = await supabase
          .from('empresas')
          .select('id,nombre,slug,logo_url,color_primario,es_maestra')
          .order('nombre')
        if (!vivo) return
        const limpias = (data || []).filter((e) => e.slug && !esMaestra(e))
        setEmpresas(limpias)
      } catch { /* vista pública: si falla, se muestra vacío */ }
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
    <div className="min-h-screen bg-white text-ink">
      {/* Barra superior */}
      <header className="sticky top-0 z-20 border-b border-cloud-line bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <img src={movtekLogo} alt="Movtek" className="h-9 w-auto object-contain" />
          <nav className="flex items-center gap-2">
            <a href="#empresas" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:text-ink sm:block">Empresas</a>
            <Link to="/login" className="btn-primary px-4 py-2 text-sm">Ingresar</Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#0b1220] text-white">
        <div className="pointer-events-none absolute -left-20 -top-24 h-[420px] w-[420px] rounded-full bg-brand-600 opacity-40 blur-[120px]" />
        <div className="pointer-events-none absolute -right-20 bottom-[-120px] h-[420px] w-[420px] rounded-full bg-mint-500 opacity-30 blur-[120px]" />
        <div className="relative mx-auto max-w-6xl px-5 py-20 sm:py-28">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/80">
            Transporte especial · Colombia
          </span>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">
            La plataforma para tu empresa de transporte especial
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/70">
            FUEC electrónico, preoperacionales, flota, conductores y reportes en un solo lugar.
            Cada empresa con su propia marca y su propio acceso.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#empresas" className="btn-primary px-6 py-3 text-base">Entra a tu empresa</a>
            <Link to="/login" className="rounded-xl border border-white/20 bg-white/5 px-6 py-3 text-base font-semibold text-white hover:bg-white/10">
              Ingresar a Movtek
            </Link>
          </div>
        </div>
      </section>

      {/* Funciones */}
      <section className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
        <h2 className="text-center font-display text-3xl font-extrabold tracking-tight">Todo lo que tu operación necesita</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-ink-soft">Pensado para las empresas de transporte especial de pasajeros.</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FUNCIONES.map((f) => (
            <div key={f.t} className="rounded-2xl border border-cloud-line bg-white p-6 shadow-card">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-2xl">{f.ic}</div>
              <h3 className="mt-4 font-display text-lg font-bold text-ink">{f.t}</h3>
              <p className="mt-1.5 text-sm text-ink-soft">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Entra a tu empresa */}
      <section id="empresas" className="border-t border-cloud-line bg-cloud/40">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <div className="flex flex-col items-center text-center">
            <h2 className="font-display text-3xl font-extrabold tracking-tight">Entra a tu empresa</h2>
            <p className="mt-3 max-w-2xl text-ink-soft">Selecciona tu empresa y te llevamos a tu plataforma.</p>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Busca tu empresa…"
              className="mt-6 w-full max-w-md rounded-xl border border-cloud-line bg-white px-4 py-3 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
            />
          </div>

          <div className="mt-10">
            {cargando ? (
              <div className="py-12 text-center text-ink-faint">Cargando empresas…</div>
            ) : filtradas.length === 0 ? (
              <div className="py-12 text-center text-ink-faint">
                {empresas.length === 0 ? 'Aún no hay empresas publicadas.' : 'No encontramos esa empresa.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {filtradas.map((e) => <TarjetaEmpresa key={e.id} e={e} />)}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pie */}
      <footer className="border-t border-cloud-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 sm:flex-row">
          <img src={movtekLogo} alt="Movtek" className="h-7 w-auto object-contain" />
          <p className="text-sm text-ink-faint">© {new Date().getFullYear()} Movtek · movtek.co</p>
        </div>
      </footer>
    </div>
  )
}
