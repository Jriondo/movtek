import { lazy, Suspense, useEffect, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { useEmpresa } from './context/EmpresaContext'
import { slugify } from './lib/db'
import { haySesionGuardada } from './lib/supabase'
import { SLUG_URL, SLUG_EMPRESA } from './lib/baseUrl'
import { esStandalone } from './lib/pwa'
import Layout from './components/Layout'

// Si una página (trozo de código) no carga —por un despliegue nuevo o caché vieja en el
// APK/TWA— limpiamos la caché y recargamos UNA sola vez, para no quedar en "Cargando…".
const REINTENTO_KEY = 'mv_reload_chunk'
async function recargarLimpio() {
  try { const regs = (await navigator.serviceWorker?.getRegistrations?.()) || []; await Promise.all(regs.map((r) => r.unregister())) } catch {}
  try { const keys = (await caches?.keys?.()) || []; await Promise.all(keys.map((k) => caches.delete(k))) } catch {}
  window.location.reload()
}
function lazyR(factory) {
  return lazy(() => Promise.race([
    factory(),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout-chunk')), 12000)),
  ]).then((mod) => {
    try { sessionStorage.removeItem(REINTENTO_KEY) } catch {}
    return mod
  }).catch((err) => {
    let ya = null
    try { ya = sessionStorage.getItem(REINTENTO_KEY) } catch {}
    if (!ya) { try { sessionStorage.setItem(REINTENTO_KEY, '1') } catch {}; recargarLimpio(); return new Promise(() => {}) }
    throw err
  }))
}

// Carga diferida: cada página se descarga solo cuando se entra a ella.
// Así la app abre rápido (no baja las 20 pantallas de una).
const Landing = lazyR(() => import('./pages/Landing'))
const Login = lazyR(() => import('./pages/Login'))
const Inicio = lazyR(() => import('./pages/Inicio'))
const Clientes = lazyR(() => import('./pages/Clientes'))
const ClienteForm = lazyR(() => import('./pages/ClienteForm'))
const Conductores = lazyR(() => import('./pages/Conductores'))
const ConductorForm = lazyR(() => import('./pages/ConductorForm'))
const Propietarios = lazyR(() => import('./pages/Propietarios'))
const PropietarioForm = lazyR(() => import('./pages/PropietarioForm'))
const Transportadoras = lazyR(() => import('./pages/Transportadoras'))
const TransportadoraForm = lazyR(() => import('./pages/TransportadoraForm'))
const Vehiculos = lazyR(() => import('./pages/Vehiculos'))
const VehiculoForm = lazyR(() => import('./pages/VehiculoForm'))
const MatrizDestinos = lazyR(() => import('./pages/MatrizDestinos'))
const Fuec = lazyR(() => import('./pages/Fuec'))
const FuecForm = lazyR(() => import('./pages/FuecForm'))
const FuecImprimir = lazyR(() => import('./pages/FuecImprimir'))
const VerificarFuec = lazyR(() => import('./pages/VerificarFuec'))
const Usuarios = lazyR(() => import('./pages/Usuarios'))
const Permisos = lazyR(() => import('./pages/Permisos'))
const Reportes = lazyR(() => import('./pages/Reportes'))
const Empresas = lazyR(() => import('./pages/Empresas'))
const FacturacionMovtek = lazyR(() => import('./pages/FacturacionMovtek'))
const Historial = lazyR(() => import('./pages/Historial'))
const NuevaPassword = lazyR(() => import('./pages/NuevaPassword'))
const AccesoEmpresa = lazyR(() => import('./pages/AccesoEmpresa'))
const EmpresaPublica = lazyR(() => import('./pages/EmpresaPublica'))
const AppConductor = lazyR(() => import('./pages/app/AppConductor'))
const Directorio = lazyR(() => import('./pages/Directorio'))
const Preoperacionales = lazyR(() => import('./pages/Preoperacionales'))
const PreoperacionalReportePage = lazyR(() => import('./pages/PreoperacionalReportePage'))
const PreguntasPreop = lazyR(() => import('./pages/PreguntasPreop'))
const PlanRodamiento = lazyR(() => import('./pages/PlanRodamiento'))
const PlanMantenimiento = lazyR(() => import('./pages/PlanMantenimiento'))
const Almacenamiento = lazyR(() => import('./pages/Almacenamiento'))
const Contenido = lazyR(() => import('./pages/Contenido'))
const Avisos = lazyR(() => import('./pages/Avisos'))
const Cotizaciones = lazyR(() => import('./pages/Cotizaciones'))
const CotizacionBrochure = lazyR(() => import('./pages/CotizacionBrochure'))
const Cobros = lazyR(() => import('./pages/Cobros'))

function Cargando() {
  return <div className="grid min-h-screen place-items-center text-ink-faint">Cargando…</div>
}

// Protege las rutas internas: si no hay sesión, manda al login.
function Protected({ children }) {
  const { user, loading, sinAcceso, empresaAjena, logout, esConductor, esMantenimiento, rolReal, empresaIdUsuario } = useAuth()
  const { empresa } = useEmpresa() || {}
  // Tope de seguridad: aunque la empresa correcta tarde, renderizamos tras 2 s (no colgar).
  const [topeEmpresa, setTopeEmpresa] = useState(false)
  useEffect(() => { const t = setTimeout(() => setTopeEmpresa(true), 2000); return () => clearTimeout(t) }, [])
  // GRACIA AL REFRESCAR: si hay sesión guardada en el dispositivo pero todavía no se
  // resolvió el usuario (red lenta), damos unos segundos más antes de decidir. Así al
  // refrescar NO se saca al usuario al login por un restablecimiento que aún va en camino.
  const [graciaSesion, setGraciaSesion] = useState(true)
  useEffect(() => { const t = setTimeout(() => setGraciaSesion(false), 9000); return () => clearTimeout(t) }, [])
  if (loading) return <div className="grid h-full place-items-center text-ink-faint">Cargando…</div>
  // El conductor usa la app simple. El de mantenimiento usa la app SOLO dentro del APK instalado;
  // en la plataforma web ve el panel normal (menú lateral), como admin/operativo.
  const enAppInstalada = esStandalone()
  if (user && (esConductor || (esMantenimiento && enAppInstalada)) && (empresa || SLUG_EMPRESA)) {
    return <Navigate to="/app" replace />
  }
  if (!user) {
    // Si HAY sesión guardada en el dispositivo, es que todavía se está restaurando
    // (al refrescar en red lenta): esperamos en "Cargando…" en vez de sacar al login.
    if (haySesionGuardada() && graciaSesion) {
      return <div className="grid h-full place-items-center text-ink-faint">Cargando…</div>
    }
    // Dentro de una empresa (subdominio o /e/slug) mostramos su login con marca; en Movtek, el login general.
    if (SLUG_EMPRESA) return <AccesoEmpresa />
    return <Navigate to="/login" replace />
  }
  // AISLAMIENTO (doble candado): dentro del subdominio/ruta de una empresa, el usuario solo
  // entra si su ficha es de ESA empresa. Señal 1: empresaAjena (al cargar el rol). Señal 2
  // (a prueba de fallos): empresa del subdominio ya resuelta vs ficha del usuario. Admin exento.
  const noPerteneceEmpresa = empresaAjena || (
    !!SLUG_EMPRESA && rolReal !== 'admin' && !!empresa?.id && !!empresaIdUsuario &&
    String(empresaIdUsuario) !== String(empresa.id)
  )
  if (noPerteneceEmpresa) return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="text-4xl">🔒</div>
        <h1 className="mt-3 font-display text-xl font-extrabold text-ink">No perteneces a esta empresa</h1>
        <p className="mt-2 text-sm text-ink-soft">Tu correo <b className="break-all text-ink">{user?.email}</b> no está registrado en esta empresa.</p>
        <p className="mt-2 text-sm text-ink-soft">Ingresa desde el enlace de la empresa donde sí tienes tu usuario.</p>
        <button className="btn-primary mt-5" onClick={logout}>Cerrar sesión</button>
      </div>
    </div>
  )
  if (sinAcceso) return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="card max-w-md p-8 text-center">
        <div className="text-4xl">🔒</div>
        <h1 className="mt-3 font-display text-xl font-extrabold text-ink">Sin acceso</h1>
        <p className="mt-2 text-sm text-ink-soft">Tu correo <b className="break-all text-ink">{user?.email}</b> no tiene un usuario activo en ninguna empresa.</p>
        <p className="mt-2 text-sm text-ink-soft">Pídele al administrador de tu empresa (o al operativo) que cree tu usuario con <b>este mismo correo</b>. No necesitas estar en Movtek.</p>
        <button className="btn-primary mt-5" onClick={logout}>Cerrar sesión</button>
      </div>
    </div>
  )
  // ANTIPARPADEO DE EMPRESA: un usuario fijado a su empresa (no superadmin) no debe ver
  // otra empresa cacheada un instante. Esperamos a que la empresa activa sea la suya
  // (o al tope de 2 s) antes de pintar la plataforma.
  const fijado = !!user && rolReal !== 'admin' && !!empresaIdUsuario
  if (fijado && empresa && empresa.id !== empresaIdUsuario && !topeEmpresa) {
    return <div className="grid h-full place-items-center text-ink-faint">Cargando…</div>
  }
  return children
}

export default function App() {
  const { user } = useAuth()
  return (
    <Suspense fallback={<Cargando />}>
    <Routes>
      {/* Verificación pública del FUEC (QR) — sin login */}
      <Route path="/verificar/:id" element={<VerificarFuec />} />
      {/* Directorio público de empresas (se abre desde la página principal en otra pestaña) */}
      <Route path="/directorio" element={<Directorio />} />
      <Route path="/nueva-password" element={<NuevaPassword />} />
      {/* App del conductor/propietario: /e/<slug>/app → aquí es /app (el prefijo /e/<slug> lo pone el basename). */}
      <Route path="/app" element={<AppConductor />} />
      {/* Brochure / propuesta comercial de una cotización (pantalla completa, para mostrar e imprimir). */}
      <Route path="/cotizacion/:id" element={<CotizacionBrochure />} />
      <Route path="/login" element={user ? <Navigate to="/inicio" replace /> : <Login />} />
      {/* Acceso con la marca de la empresa (botón "Ingresar" de su portada pública). */}
      <Route path="/ingresar" element={user ? <Navigate to="/inicio" replace /> : (SLUG_EMPRESA ? <AccesoEmpresa /> : <Login />)} />
      {/* La raíz "/" es SIEMPRE la página pública (movtek.co o la portada de la empresa),
          aunque haya sesión iniciada. La plataforma vive en "/inicio" y se abre con
          "Ingresar" (nueva pestaña). Así la portada nunca se convierte sola en plataforma. */}
      <Route path="/" element={SLUG_EMPRESA ? <EmpresaPublica /> : <Landing />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route path="inicio" element={<Inicio />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="clientes/nuevo" element={<ClienteForm />} />
        <Route path="clientes/:id" element={<ClienteForm />} />
        <Route path="conductores" element={<Conductores />} />
        <Route path="conductores/nuevo" element={<ConductorForm />} />
        <Route path="conductores/:id" element={<ConductorForm />} />
        <Route path="propietarios" element={<Propietarios />} />
        <Route path="propietarios/nuevo" element={<PropietarioForm />} />
        <Route path="propietarios/:id" element={<PropietarioForm />} />
        <Route path="transportadoras" element={<Transportadoras />} />
        <Route path="transportadoras/nuevo" element={<TransportadoraForm />} />
        <Route path="transportadoras/:id" element={<TransportadoraForm />} />
        <Route path="vehiculos" element={<Vehiculos />} />
        <Route path="vehiculos/nuevo" element={<VehiculoForm />} />
        <Route path="vehiculos/:id" element={<VehiculoForm />} />
        <Route path="destinos" element={<MatrizDestinos />} />
        <Route path="fuec" element={<Fuec />} />
        <Route path="fuec/nuevo" element={<FuecForm />} />
        <Route path="fuec/duplicar/:id" element={<FuecForm duplicar />} />
        <Route path="fuec/:id" element={<FuecForm />} />
        <Route path="fuec/:id/imprimir" element={<FuecImprimir />} />
        <Route path="preoperacionales" element={<Preoperacionales />} />
        <Route path="preoperacionales/reporte" element={<PreoperacionalReportePage />} />
        <Route path="preoperacionales/preguntas" element={<PreguntasPreop />} />
        <Route path="rodamiento" element={<PlanRodamiento />} />
        <Route path="mantenimiento" element={<PlanMantenimiento />} />
        <Route path="cobros" element={<Cobros />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="permisos" element={<Permisos />} />
        <Route path="reportes" element={<Reportes />} />
        <Route path="almacenamiento" element={<Almacenamiento />} />
        <Route path="contenido" element={<Contenido />} />
        <Route path="avisos" element={<Avisos />} />
        <Route path="cotizaciones" element={<Cotizaciones />} />
        <Route path="empresas" element={<Empresas />} />
        <Route path="facturacion" element={<FacturacionMovtek />} />
        <Route path="historial" element={<Historial />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/inicio' : '/'} replace />} />
    </Routes>
    </Suspense>
  )
}
