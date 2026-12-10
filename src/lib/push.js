import { supabase, isSupabaseConfigured } from './supabase'

// Llave pública VAPID (es pública, no es secreto). Se puede sobrescribir con una variable de entorno.
export const VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC_KEY
  || 'BM-l-azrYjPngGEFjh9g18AF7GceZULvDOFw2bQ-FdCqPMCyRUV-0L1lFtWGJYdl8d3_20x4gXRHdBpyDA2WbhY'

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

// Suscribe al conductor a las notificaciones push y guarda la suscripción en Supabase.
// Devuelve { ok, motivo }.
export async function activarPushConductor({ empresa, conductor, email }) {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, motivo: 'no-soportado' }
    if (!('Notification' in window)) return { ok: false, motivo: 'no-soportado' }
    // Intentamos pedir el permiso siempre que no esté concedido. Si solo se "descartó"
    // (sin denegar), Chrome vuelve a mostrar el cuadro; si ya fue DENEGADO, el sistema
    // responde "denied" al instante sin cuadro (regla de Android), y guiamos a Ajustes.
    if (Notification.permission !== 'granted') {
      const perm = await Notification.requestPermission().catch(() => Notification.permission)
      if (perm !== 'granted') return { ok: false, motivo: 'sin-permiso' }
    }

    // Asegura que el service worker esté listo (con tiempo límite para no quedar pegado).
    if (!navigator.serviceWorker.controller) { try { await navigator.serviceWorker.register('/sw.js') } catch {} }
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, rej) => setTimeout(() => rej(new Error('sw-timeout')), 8000)),
    ])

    const appKey = urlBase64ToUint8Array(VAPID_PUBLIC)
    let sub = await reg.pushManager.getSubscription()
    // Si ya existe pero con OTRA llave (p. ej. una vieja), se cancela y se vuelve a suscribir.
    if (sub) {
      const prev = new Uint8Array(sub.options?.applicationServerKey || [])
      const igual = prev.length === appKey.length && prev.every((b, i) => b === appKey[i])
      if (!igual) { try { await sub.unsubscribe() } catch {} sub = null }
    }
    if (!sub) {
      // El suscribir con el servicio de push (FCM) puede tardar o quedarse pegado en
      // teléfonos sin servicios de Google o con mala señal: le ponemos un límite.
      sub = await Promise.race([
        reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('subscribe-timeout')), 15000)),
      ])
    }

    // Sin Supabase (modo demo) no hay servidor que envíe; igual queda suscrito localmente.
    if (!isSupabaseConfigured) return { ok: true, demo: true }

    const json = sub.toJSON()
    const fila = {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      empresa_id: empresa?.id || null,
      conductor_id: conductor?.id || null,
      user_email: email || null,
    }
    // Guardar la suscripción, también con límite de tiempo para no quedar colgado.
    const up = await Promise.race([
      supabase.from('push_subscriptions').upsert(fila, { onConflict: 'endpoint' }),
      new Promise((res) => setTimeout(() => res({ error: { message: 'guardar-timeout' } }), 10000)),
    ])
    if (up?.error) return { ok: false, motivo: up.error.message }
    return { ok: true }
  } catch (e) {
    return { ok: false, motivo: e?.message || 'error' }
  }
}

// Suscribe a un usuario de la PLATAFORMA WEB (p. ej. mantenimiento) a las notificaciones.
// Igual que el conductor pero sin ficha de conductor: se identifica por el correo.
export async function activarPushUsuario({ empresa, email }) {
  return activarPushConductor({ empresa, conductor: null, email })
}
