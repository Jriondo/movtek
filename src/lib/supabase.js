import { createClient } from '@supabase/supabase-js'

// Lee las credenciales desde variables de entorno (.env).
// La "anon key" está pensada para usarse en el frontend: es pública y segura.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Si todavía no has conectado Supabase, la app funciona en "modo demo".
export const isSupabaseConfigured = Boolean(url && key)

// Dónde se guarda la sesión (TANTO en la app instalada como en el navegador web):
//  · sessionStorage -> la sesión vive SOLO mientras la app/pestaña está abierta.
//    Al cerrar la app (o el navegador) hay que volver a INGRESAR de nuevo (más seguro).
function authStorage() {
  try { return window.sessionStorage } catch { return undefined }
}

export const supabase = isSupabaseConfigured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storage: authStorage() } })
  : null

// Cliente auxiliar (sin persistir sesión): para crear accesos de otros usuarios
// sin tocar la sesión del administrador que está conectado.
export const supabaseAux = isSupabaseConfigured
  ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'movtek-aux' } })
  : null
