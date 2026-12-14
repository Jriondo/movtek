// Service worker: instala la app (PWA/TWA) y acelera la carga con caché inteligente.
// OJO: al subir este número, TODOS los dispositivos renuevan la caché (se borra la vieja).
// Súbelo cuando una versión en caché quede desincronizada y la app se quede "Cargando".
const CACHE = 'movtek-app-v13'

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    // Guarda el cascarón de la app para abrir al instante aunque la red esté lenta.
    try { const c = await caches.open(CACHE); await c.add('/') } catch {}
    self.skipWaiting()
  })())
})
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  const esNavegacion = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')

  // HTML / navegación: RED primero (y caché solo como respaldo sin señal).
  // IMPORTANTE: el "cascarón" (index.html) apunta a los archivos de la app por su nombre.
  // Si servimos un index.html viejo desde la caché, apuntaría a archivos que ya cambiaron
  // de nombre en la última actualización y la app falla (p. ej. no descarga el Excel).
  // Por eso, con internet, SIEMPRE traemos el index.html más nuevo; sin internet, usamos
  // el guardado. Los /assets/ (abajo) sí siguen siendo caché-primero, así que la app
  // sigue abriendo rápido.
  if (esNavegacion) {
    e.respondWith((async () => {
      try {
        const r = await fetch(req)
        if (r && r.ok) { caches.open(CACHE).then((c) => c.put('/', r.clone())).catch(() => {}); return r }
      } catch { /* sin red: usamos lo guardado */ }
      return (await caches.match('/')) || (await caches.match(req)) || fetch(req)
    })())
    return
  }

  // Recursos con hash en /assets/ (JS, CSS, imágenes): son inmutables → CACHÉ primero = instantáneo.
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}) }
        return res
      }))
    )
    return
  }

  // Resto (API, logos, etc.): red primero; no se cachea /api (datos dinámicos).
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok && url.origin === self.location.origin && !url.pathname.startsWith('/api/')) {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {})
      }
      return res
    }).catch(() => caches.match(req))
  )
})

// ---- Notificaciones push (recordatorio de preoperacional) ----
self.addEventListener('push', (e) => {
  let data = {}
  try { data = e.data ? e.data.json() : {} } catch { data = { body: e.data && e.data.text() } }
  const titulo = data.title || 'Preoperacional pendiente'
  const opciones = {
    body: data.body || 'Recuerda hacer la preoperacional de hoy.',
    icon: data.icon || '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'preop-recordatorio',
    renotify: true,
    data: { url: data.url || '/' },
  }
  e.waitUntil(self.registration.showNotification(titulo, opciones))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
      for (const c of lista) { if (c.url.includes(url) && 'focus' in c) return c.focus() }
      if (self.clients.openWindow) return self.clients.openWindow(url)
    })
  )
})
