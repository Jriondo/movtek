import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { EmpresaProvider } from './context/EmpresaContext.jsx'
import { BASENAME } from './lib/baseUrl'
import { initTema } from './lib/tema'
import { sincronizarSesionEntrePestanas } from './lib/sesionTabs'

// Tema: en la app/APK siempre oscuro; en PC según la preferencia (Automático/Claro/Oscuro).
// La impresión siempre sale en blanco (la piel oscura solo aplica en pantalla).
initTema()

// Comparte la sesión entre pestañas del mismo navegador (web), para que
// "Abrir en pestaña nueva" funcione. Al cerrar todo, la sesión se pierde.
sincronizarSesionEntrePestanas()

// Si se publica una versión nueva mientras la app está abierta, los archivos
// con nombre viejo dejan de existir y una carga diferida (ej. generar PDF/Excel)
// puede fallar con "Failed to fetch dynamically imported module". Recargamos
// UNA sola vez para tomar la versión nueva (con tope para no entrar en bucle).
async function recuperarDeVersionVieja() {
  // Borra el service worker y TODA la caché guardada para forzar traer la versión
  // nueva desde internet. Sin esto, al recargar el SW viejo volvería a entregar los
  // archivos viejos y la app seguiría pegada (y fallos como "no descarga el Excel").
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister().catch(() => {})))
    }
  } catch { /* noop */ }
  try {
    if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k).catch(() => {}))) }
  } catch { /* noop */ }
  try { window.location.reload() } catch { /* noop */ }
}
window.addEventListener('vite:preloadError', (e) => {
  try { e.preventDefault?.() } catch {}
  const ahora = Date.now()
  let ult = 0
  try { ult = Number(sessionStorage.getItem('mv_recarga_chunk') || 0) } catch {}
  if (ahora - ult > 10000) {
    try { sessionStorage.setItem('mv_recarga_chunk', String(ahora)) } catch {}
    recuperarDeVersionVieja()
  }
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={BASENAME}>
      <AuthProvider>
        <EmpresaProvider>
          <App />
        </EmpresaProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
