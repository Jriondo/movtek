// Detecta si la URL actual está dentro de una empresa (/e/<slug>/...).
// El router usa BASENAME como prefijo: así, al navegar, la dirección mantiene /e/<slug>
// sin tener que cambiar cada enlace de la app.
const m = (typeof window !== 'undefined' ? window.location.pathname : '').match(/^\/e\/([^/]+)/)
export const SLUG_URL = m ? m[1] : ''
export const BASENAME = SLUG_URL ? `/e/${SLUG_URL}` : '/'
