import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { getEmpresaPorSlug } from '../lib/db'
import { SLUG_EMPRESA } from '../lib/baseUrl'
import { applyTheme } from '../lib/theme'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import Login from './Login'

// Página de acceso con la marca de cada empresa: movtek.app/e/<slug>
export default function AccesoEmpresa() {
  const slug = SLUG_EMPRESA
  const { user } = useAuth()
  const { entrarAEmpresa } = useEmpresa() || {}
  const [empresa, setEmpresa] = useState(undefined)

  useEffect(() => {
    getEmpresaPorSlug(slug).then((e) => {
      setEmpresa(e || null)
      if (e?.color_primario) applyTheme({ primary: e.color_primario, accent: e.color_acento })
      // Deja fijada esta empresa para que, al iniciar sesión, la plataforma sea la suya.
      if (e) entrarAEmpresa?.(e)
    }).catch(() => setEmpresa(null))
  }, [slug])

  // Si ya tiene sesión, entra a la app.
  if (user) return <Navigate to="/inicio" replace />

  if (empresa === undefined) return <div className="grid min-h-full place-items-center text-ink-faint">Cargando…</div>
  if (empresa === null) return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="text-4xl">🔎</div>
        <h1 className="mt-3 font-display text-xl font-extrabold text-ink">Empresa no encontrada</h1>
        <p className="mt-2 text-sm text-ink-soft">El link “/e/{slug}” no corresponde a ninguna empresa. Verifica la dirección con tu empresa.</p>
      </div>
    </div>
  )

  return <Login marca={empresa} />
}
