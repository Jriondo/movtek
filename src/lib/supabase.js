import { createClient } from '@supabase/supabase-js'

// Lee las credenciales desde variables de entorno (.env).
// La "anon key" está pensada para usarse en el frontend: es pública y segura.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Si todavía no has conectado Supabase, la app funciona en "modo demo".
export const isSupabaseConfigured = Boolean(url && key)

// ¿La app está instalada (APK/PWA)? Allí la sesión SÍ se mantiene (uso diario en campo).
function appInstalada() {
  try {
    return typeof window !== 'undefined' && (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator.standalone === true ||
      /MovtekApp/.test(navigator.userAgent || '')
    )
  } catch { return false }
}

// Dónde se guarda la sesión:
//  · App instalada (APK/PWA) -> localStorage: la sesión SIGUE abierta al cerrar y volver
//    a abrir; el conductor regresa a su trabajo (origen/destino), no a la portada.
//  · Navegador web (plataforma) -> sessionStorage: la sesión vive SOLO mientras la pestaña
//    está abierta; al cerrarla hay que volver a INGRESAR (más seguro en PC compartido).
function authStorage() {
  try { return appInstalada() ? window.localStorage : window.sessionStorage } catch { return undefined }
}

export const supabase = isSupabaseConfigured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storage: authStorage() } })
  : null

// Cliente auxiliar (sin persistir sesión): para crear accesos de otros usuarios
// sin tocar la sesión del administrador que está conectado.
export const supabaseAux = isSupabaseConfigured
  ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'movtek-aux' } })
  : null
