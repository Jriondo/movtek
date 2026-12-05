// ============================================================
//  Comparte la sesión entre PESTAÑAS del mismo navegador (solo WEB).
//
//  Motivo: en la web la sesión vive en sessionStorage para que al
//  CERRAR el navegador se pierda (seguridad en PC compartido). Pero
//  sessionStorage no se comparte entre pestañas, así que al "Abrir en
//  pestaña nueva" un módulo, esa pestaña arrancaba SIN sesión -> error.
//
//  Solución: cuando una pestaña nueva arranca sin sesión, le pide la
//  sesión a las demás pestañas abiertas (vía evento 'storage' de
//  localStorage, que sí viaja entre pestañas). Otra pestaña le pasa el
//  contenido y la nueva recarga ya con sesión.
//
//  Al cerrar TODAS las pestañas, sessionStorage queda vacío en todas:
//  la seguridad de "cerrar = salir" se mantiene intacta.
//
//  La app instalada (APK/PWA) usa localStorage y no necesita esto.
// ============================================================

function esAppInstalada() {
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true ||
      /MovtekApp/i.test(navigator.userAgent || '')
    )
  } catch {
    return false
  }
}

export function sincronizarSesionEntrePestanas() {
  try {
    if (typeof window === 'undefined') return
    if (esAppInstalada()) return // la app usa localStorage: no aplica

    const PEDIR = 'movtek_pedir_sesion'
    const ENVIAR = 'movtek_enviar_sesion'

    // ¿Esta pestaña tiene ya una sesión de Supabase guardada?
    // (Supabase puede guardar el token "en partes": sb-...-auth-token, .0, .1)
    const tieneSesion = () => {
      try {
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i)
          if (k && k.indexOf('-auth-token') !== -1) return true
        }
      } catch {}
      return false
    }

    window.addEventListener('storage', (e) => {
      try {
        // Otra pestaña pide la sesión: si la tenemos, se la enviamos.
        if (e.key === PEDIR && e.newValue) {
          if (tieneSesion()) {
            const volcado = {}
            for (let i = 0; i < sessionStorage.length; i++) {
              const k = sessionStorage.key(i)
              volcado[k] = sessionStorage.getItem(k)
            }
            localStorage.setItem(ENVIAR, JSON.stringify(volcado))
            localStorage.removeItem(ENVIAR)
          }
          return
        }
        // Nos llega la sesión de otra pestaña: la aplicamos y recargamos.
        if (e.key === ENVIAR && e.newValue && !tieneSesion()) {
          const data = JSON.parse(e.newValue)
          for (const k in data) {
            if (Object.prototype.hasOwnProperty.call(data, k)) {
              sessionStorage.setItem(k, data[k])
            }
          }
          if (tieneSesion()) window.location.reload()
        }
      } catch {}
    })

    // Si arrancamos sin sesión, pedírsela a las demás pestañas abiertas.
    if (!tieneSesion()) {
      localStorage.setItem(PEDIR, String(Date.now()))
      localStorage.removeItem(PEDIR)
    }
  } catch {}
}
