// Detecta si la URL actual está dentro de una empresa (/e/<slug>/...).
// El router usa BASENAME como prefijo: así, al navegar, la dirección mantiene /e/<slug>
// sin tener que cambiar cada enlace de la app.
const m = (typeof window !== 'undefined' ? window.location.pathname : '').match(/^\/e\/([^/]+)/)
export const SLUG_URL = m ? m[1] : ''
export const BASENAME = SLUG_URL ? `/e/${SLUG_URL}` : '/'

// Empresa indicada por el parámetro ?emp= (ej. en el enlace de correo /nueva-password?emp=slug).
const mp = (typeof window !== 'undefined' ? window.location.href : '').match(/[?&]emp=([^&#]+)/)
export const EMP_PARAM = mp ? decodeURIComponent(mp[1]) : ''

// Empresa por SUBDOMINIO (ej. transmovilisate.movtek.co -> "transmovilisate").
// No aplica en localhost ni en el host de Vercel (ahí se usa /e/<slug>).
function subdominioSlug() {
  if (typeof window === 'undefined') return ''
  const host = (window.location.hostname || '').toLowerCase()
  if (/^(localhost$|127\.|0\.|\d+\.\d+\.\d+\.\d+$)/.test(host)) return ''
  if (host.endsWith('.vercel.app')) return ''
  const parts = host.split('.')
  if (parts.length < 3) return ''            // movtek.co / ejemplo.com -> sin subdominio de empresa
  const sub = parts[0]
  if (['www', 'movtek', 'app', 'api', 'mail'].includes(sub)) return ''
  return sub
}
export const SUBDOMAIN_SLUG = subdominioSlug()

// Empresa activa de la URL: por subdominio o por la ruta /e/<slug>.
export const SLUG_EMPRESA = SUBDOMAIN_SLUG || SLUG_URL
