import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { SLUG_EMPRESA, linkAppEmpresa } from '../../lib/baseUrl'
import { GPS_INTERVALO_MS } from '../../lib/ajustes'
import { getEmpresaPorSlug, vehiculosDeConductor, conductorDeUsuario, preoperacionalHoy, listVehiculos, listFuec, listRodamiento, saveRodamiento, listMantPlan, listPreoperacionales, estadoMantenimiento, fechaLocalISO, getPropietario, propietarioTieneVehiculo, probarNotificacion, tiempoRecorrido, kmRecorrido, distanciaGps, distanciaMetros, generarRetorno, esAreaMetropolitana, listEmpresas, getMantVencNotas, saveMantVencNota, listConductores, nombreConductor, actualizarPosicionRuta } from '../../lib/db'

// FUEC se carga solo cuando un propietario/admin entra a generarlo (no pesa para el conductor).
const FuecForm = lazy(() => import('../FuecForm'))
const FuecImprimir = lazy(() => import('../FuecImprimir'))
// Reportes (vencimientos) reutiliza la página de la plataforma; filtra sola por rol.
const Reportes = lazy(() => import('../Reportes'))
// Cobros reutiliza la página de la plataforma (filtra sola por rol: el propietario ve los suyos).
const Cobros = lazy(() => import('../Cobros'))
// Mapa del recorrido GPS: se carga solo cuando se abre (no pesa en la carga inicial).
const MapaRecorrido = lazy(() => import('../../components/MapaRecorrido'))
import { leerTrack, guardarTrack, limpiarTrack } from '../../lib/gpsTrack'
import { TIPO } from '../../lib/preoperacional'
import { moduloHabilitado, moduloHabilitadoUnion } from '../../lib/modulos'
import { applyTheme } from '../../lib/theme'
import { activarPwaEmpresa, esStandalone, esApk, abrirEnChrome } from '../../lib/pwa'
import { haySesionGuardada } from '../../lib/supabase'
import { activarPushConductor, activarPushUsuario } from '../../lib/push'
import InstalarApp from '../../components/InstalarApp'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useEmpresa } from '../../context/EmpresaContext'
import PasswordInput from '../../components/PasswordInput'
import PantallaAcceso from '../../components/PantallaAcceso'
import ModalCambiarPass from '../../components/ModalCambiarPass'
import PreoperacionalCaptura from './PreoperacionalCaptura'
import DocumentosApp from './DocumentosApp'
import DocumentosEntidad from '../../components/DocumentosEntidad'
import SelectorTema from '../../components/SelectorTema'
import BannerAvisos from '../../components/BannerAvisos'
import { ModalMant, ModalResultado, dentroPeriodo, derivarVencimientos } from '../PlanMantenimiento'

// App de conductores (PWA) por empresa: movtek.app/e/<slug>/app
export default function AppConductor() {
  const slug = SLUG_EMPRESA
  const { user, loading: authLoading, rol, rolReal, login, logout, empresaIdUsuario, conductorId, esConductor, esPropietario, esAdmin, esOperativo, esMantenimiento, propietarioId, sinAcceso, empresaAjena } = useAuth()
  const { entrarAEmpresa } = useEmpresa() || {}
  // Copia local de la empresa por slug: abre al instante aunque la red esté lenta.
  const cacheKey = `movtek_emp_slug_${slug}`
  const [empresa, setEmpresa] = useState(() => {
    try { const s = localStorage.getItem(cacheKey); return s ? JSON.parse(s) : undefined } catch { return undefined }
  })
  const [tardando, setTardando] = useState(false)
  // Gracia al refrescar/volver: si hay sesión guardada pero aún no se restaura, esperamos
  // en "Cargando…" en vez de mandar al login (evita quedar "ingresando" sin entrar).
  const [graciaSesion, setGraciaSesion] = useState(true)
  useEffect(() => { const t = setTimeout(() => setGraciaSesion(false), 9000); return () => clearTimeout(t) }, [])
  // Empresa ACTIVA dentro del APK: por defecto la del subdominio, pero el superadmin
  // puede cambiarla con el selector (ve y atiende cualquier empresa sin salir del APK).
  const [empresaActiva, setEmpresaActiva] = useState(null)
  const [todasEmp, setTodasEmp] = useState([])
  const empresaView = empresaActiva || empresa
  // El superadmin carga la lista de todas las empresas para poder cambiar.
  useEffect(() => {
    if (rolReal !== 'admin') { setTodasEmp([]); return }
    listEmpresas().then((es) => setTodasEmp(es || [])).catch(() => setTodasEmp([]))
  }, [rolReal])
  function cambiarEmpresaApp(id) {
    const e = todasEmp.find((x) => String(x.id) === String(id))
    if (!e) return
    setEmpresaActiva(e)
    try { if (e.color_primario) applyTheme({ primary: e.color_primario, accent: e.color_acento }) } catch {}
  }

  useEffect(() => {
    // Si no hay copia local, mostramos "Cargando…" con reintento tras 10 s.
    let tieneCache = false
    try { tieneCache = !!localStorage.getItem(cacheKey) } catch {}
    setTardando(false)
    const t = tieneCache ? null : setTimeout(() => setTardando(true), 10000)
    getEmpresaPorSlug(slug).then((e) => {
      if (t) clearTimeout(t)
      if (e) {
        setEmpresa(e)
        try { localStorage.setItem(cacheKey, JSON.stringify(e)) } catch {}
        if (e.color_primario) applyTheme({ primary: e.color_primario, accent: e.color_acento })
        entrarAEmpresa?.(e); activarPwaEmpresa(e, slug)
      } else if (!tieneCache) {
        setEmpresa(null)
      }
    }).catch(() => { if (t) clearTimeout(t); if (!tieneCache) setEmpresa(null) })
    return () => { if (t) clearTimeout(t) }
  }, [slug])

  // Refresca la empresa (incluye los PERMISOS por rol) cada vez que se vuelve a abrir la app.
  // En el APK (TWA) la pantalla a veces "revive" sin recargar: así los cambios de permisos
  // que hizo la empresa en la plataforma aparecen al volver a entrar, sin reinstalar.
  useEffect(() => {
    const refrescar = () => {
      if (document.visibilityState !== 'visible' || !slug) return
      getEmpresaPorSlug(slug).then((e) => {
        if (!e) return
        setEmpresa(e)
        try { localStorage.setItem(cacheKey, JSON.stringify(e)) } catch {}
      }).catch(() => {})
    }
    document.addEventListener('visibilitychange', refrescar)
    window.addEventListener('focus', refrescar)
    return () => {
      document.removeEventListener('visibilitychange', refrescar)
      window.removeEventListener('focus', refrescar)
    }
  }, [slug])

  async function recargarLimpio() {
    try { const regs = (await navigator.serviceWorker?.getRegistrations?.()) || []; await Promise.all(regs.map((r) => r.unregister())) } catch {}
    try { const keys = (await caches?.keys?.()) || []; await Promise.all(keys.map((k) => caches.delete(k))) } catch {}
    window.location.reload()
  }

  if (empresa === undefined) return (
    <Pantalla>
      <div className="text-center">
        <p style={{ color: 'var(--app-text-soft)' }}>Cargando…</p>
        {tardando && (
          <div className="mt-4">
            <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Está tardando más de lo normal.</p>
            <button onClick={recargarLimpio} className="btn-primary mt-3">↻ Reintentar</button>
          </div>
        )}
      </div>
    </Pantalla>
  )
  if (empresa === null) return (
    <Pantalla>
      <div className="text-center">
        <div className="text-4xl">🔎</div>
        <h1 className="mt-3 font-display text-xl font-extrabold" style={{ color: 'var(--app-text)' }}>Empresa no encontrada</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>Verifica el enlace con tu empresa.</p>
      </div>
    </Pantalla>
  )

  // Mientras se restaura la sesión guardada, no mostramos el login (evita que al
  // refrescar parezca que te sacó). Solo si ya terminó de cargar y no hay sesión.
  if (authLoading) return <Pantalla><p style={{ color: 'var(--app-text-soft)' }}>Cargando…</p></Pantalla>
  // Si hay sesión guardada en el teléfono pero aún no se resuelve el usuario (al volver de
  // los Ajustes o al refrescar), esperamos en "Cargando…" en vez de mostrar el login.
  if (!user && haySesionGuardada() && graciaSesion) return <Pantalla><p style={{ color: 'var(--app-text-soft)' }}>Cargando…</p></Pantalla>
  if (!user) return <LoginConductor empresa={empresa} onLogin={login} />
  // AISLAMIENTO (doble candado): el usuario solo entra si su ficha pertenece a la empresa
  // de ESTE subdominio. Señal 1: empresaAjena (calculada al cargar el rol). Señal 2 (a prueba
  // de fallos): la empresa del subdominio ya resuelta (empresa.id) vs la ficha del usuario
  // (empresaIdUsuario). El superadmin Movtek (rolReal 'admin') queda exento.
  const noPerteneceEmpresa = empresaAjena || (
    !!slug && rolReal !== 'admin' && !!empresa?.id && !!empresaIdUsuario &&
    String(empresaIdUsuario) !== String(empresa.id)
  )
  if (noPerteneceEmpresa) {
    return (
      <Pantalla>
        <div className="text-center">
          <div className="text-4xl">🔒</div>
          <h1 className="mt-3 font-display text-xl font-extrabold" style={{ color: 'var(--app-text)' }}>No perteneces a esta empresa</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>Tu usuario no está registrado en {empresa?.nombre || 'esta empresa'}. Ingresa desde el enlace de la empresa donde sí tienes acceso.</p>
          <button onClick={logout} className="btn-ghost mt-4">Salir</button>
        </div>
      </Pantalla>
    )
  }
  // Administrativos (superadmin, admin de empresa, operativo) → plataforma completa,
  // con los MISMOS módulos que en la web (ya es responsive y está organizada).
  // Mantenimiento en la WEB (no en el APK instalado) también usa la plataforma.
  if (esAdmin || rol === 'admin_empresa' || esOperativo || (esMantenimiento && !esStandalone())) {
    return <Navigate to="/inicio" replace />
  }
  // Mantenimiento → app con Preoperacional y Ficha de mantenimientos (todas las empresas).
  // Si además es propietario o conductor, se le adjunta la app de ese rol (misma ficha por cédula).
  const selEmp = { empresas: todasEmp, empresaActivaId: empresaView?.id, onCambiarEmpresa: cambiarEmpresaApp }
  if (esMantenimiento) {
    if (propietarioId) {
      return <HomeFuec empresa={empresaView} user={user} propietarioId={propietarioId} esPropietario conductorId={conductorId} onLogout={logout} conMantenimiento {...selEmp} />
    }
    if (conductorId) {
      return <Home empresa={empresaView} user={user} conductorId={conductorId} onLogout={logout} conMantenimiento {...selEmp} />
    }
    return <PanelMantenimiento empresa={empresaView} onLogout={logout} {...selEmp} />
  }
  // Propietario → app de FUEC. Conductor → app de preoperacional.
  if (esPropietario) {
    return <HomeFuec empresa={empresaView} user={user} propietarioId={propietarioId} esPropietario={esPropietario} conductorId={conductorId} onLogout={logout} {...selEmp} />
  }
  if (!esConductor && sinAcceso) {
    return (
      <Pantalla>
        <div className="text-center">
          <div className="text-4xl">🔒</div>
          <h1 className="mt-3 font-display text-xl font-extrabold" style={{ color: 'var(--app-text)' }}>Sin acceso</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>Tu usuario no está habilitado en {empresa?.nombre}. Habla con tu empresa.</p>
          <button onClick={logout} className="btn-ghost mt-4">Salir</button>
        </div>
      </Pantalla>
    )
  }
  return <Home empresa={empresaView} user={user} conductorId={conductorId} onLogout={logout} {...selEmp} />
}

function Pantalla({ children }) {
  // Mismo fondo oscuro que la app, para que no haya parpadeo claro→oscuro al cargar.
  return <div className="grid min-h-screen place-items-center p-6" style={{ background: 'var(--app-bg)', color: 'var(--app-text-soft)' }}>{children}</div>
}

// Botón para que el ADMINISTRADOR que está "viendo como" otro rol (p. ej. mantenimiento)
// regrese a su rol original. Solo aparece para el superadmin mientras previsualiza otro rol.
function BotonVolverRol() {
  const { rolReal, verComo, setVerComo } = useAuth()
  if (rolReal !== 'admin' || !verComo) return null
  return (
    <button onClick={() => setVerComo('')} title="Volver a mi rol de administrador"
      className="rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur">↩︎ Mi rol</button>
  )
}

// Selector de empresa DENTRO del APK (solo para el superadministrador): le permite ver y
// atender cualquier empresa sin salir de la app ni volver a la plataforma web.
function SelectorEmpresaApp({ empresas, empresaActivaId, onCambiarEmpresa }) {
  const { rolReal } = useAuth()
  if (rolReal !== 'admin' || !empresas || empresas.length < 2) return null
  return (
    <select value={empresaActivaId || ''} onChange={(e) => onCambiarEmpresa?.(e.target.value)} title="Cambiar de empresa"
      className="truncate rounded-lg bg-white/25 px-2 py-1.5 text-sm font-semibold backdrop-blur" style={{ color: '#fff', maxWidth: 150 }}>
      {empresas.map((e) => <option key={e.id} value={e.id} style={{ color: '#000' }}>{e.nombre}</option>)}
    </select>
  )
}

// Modal para registrar el estado de un vencimiento de documento: se actualizó o se aplazó, con motivo.
function ModalNotaVenc({ datos, onClose, onGuardar }) {
  const { r, estado } = datos
  const esAct = estado === 'actualizado'
  const [motivo, setMotivo] = useState(r?.nota?.motivo || '')
  const [busy, setBusy] = useState(false)
  async function guardar() { setBusy(true); await onGuardar(r, estado, motivo.trim()) }
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-0 sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="w-full rounded-t-3xl p-5 sm:max-w-md sm:rounded-3xl" style={{ background: 'var(--app-surface)', color: 'var(--app-text)' }} onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold">{esAct ? '📄 El documento se actualizó' : '⏳ El trámite se aplazó'}</h2>
        <p className="mt-0.5 text-sm" style={{ color: 'var(--app-text-soft)' }}>{r?.placa} · {r?.descripcion}</p>
        <label className="mt-3 block text-sm font-bold">{esAct ? 'Observación (opcional)' : 'Motivo del aplazamiento'}</label>
        <textarea rows={3} className="mt-1 w-full rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface-2)', color: 'var(--app-text)' }}
          value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={esAct ? 'Ej. SOAT renovado; falta actualizar la fecha en el sistema.' : '¿Por qué se aplazó el trámite?'} />
        <p className="mt-2 text-[11px]" style={{ color: 'var(--app-text-soft)' }}>Queda visible para el administrador y para mantenimiento. No se quita hasta que cambie la fecha real del documento.</p>
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl py-2.5 text-sm font-bold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>Cancelar</button>
          <button onClick={guardar} disabled={busy || (!esAct && !motivo.trim())}
            className="flex-1 rounded-xl py-2.5 text-sm font-extrabold text-white" style={{ background: esAct ? '#0e9488' : '#b45309', opacity: (busy || (!esAct && !motivo.trim())) ? 0.6 : 1 }}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// ---------- LOGIN / REGISTRO del conductor (marca de la empresa) ----------
function LoginConductor({ empresa, onLogin }) {
  const { registrarConductor, recuperarPassword } = useAuth()
  const [modo, setModo] = useState('login')   // 'login' | 'registro'
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [doc, setDoc] = useState('')
  const [tel, setTel] = useState('')
  const [dir, setDir] = useState('')
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  // En el navegador se muestra solo el aviso de descargar; el login está dentro de la app ya instalada.
  const [verLogin, setVerLogin] = useState(esStandalone())

  async function entrar(e) {
    e.preventDefault()
    setErr(''); setBusy(true)
    try { await onLogin(email.trim(), pass) }
    catch (e) { setErr('Correo o contraseña incorrectos.'); setBusy(false) }
  }

  async function recuperar() {
    setErr(''); setInfo('')
    const correo = email.trim()
    if (!correo) { setErr('Escribe tu correo arriba y vuelve a tocar “¿Olvidaste tu contraseña?”.'); return }
    setBusy(true)
    try {
      await recuperarPassword(correo)
      setInfo('📧 Te enviamos un correo para restablecer tu contraseña. Ábrelo, crea la nueva y vuelve a ingresar.')
    } catch (e) {
      setErr('No se pudo enviar el correo. Verifica que esté bien escrito.')
    }
    setBusy(false)
  }

  async function crearAcceso(e) {
    e.preventDefault()
    setErr(''); setInfo(''); setBusy(true)
    const r = await registrarConductor({ empresaId: empresa.id, documento: doc.trim(), email: email.trim(), password: pass, telefono: tel.trim(), direccion: dir.trim() })
    setBusy(false)
    if (r.ok) {
      if (r.needsConfirmation) setInfo('✅ ¡Acceso creado! Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego ingresa aquí con tu correo y contraseña.')
      // si no requiere confirmación, la sesión ya entra sola.
      return
    }
    if (r.motivo === 'no-ficha') setErr(`No encontramos tu documento en ${empresa?.nombre}. Debes estar registrado por tu empresa. Habla con ellos para tu creación.`)
    else if (r.motivo === 'sin-vehiculo') setErr('Estás registrado pero aún no tienes un vehículo asignado. Habla con tu empresa para que te asignen uno.')
    else if (r.motivo === 'sin-documento') setErr('Escribe tu número de documento.')
    else if (r.motivo === 'sin-correo') setErr('Escribe un correo para tu acceso.')
    else if (r.motivo === 'auth') setErr('No se pudo crear el acceso: ' + (r.error || '') + '. Si ya tienes cuenta, usa "Ingresar".')
    else if (r.motivo === 'falta-rpc') setErr('El autoregistro aún no está habilitado en el sistema. Avísale a tu empresa (falta activar la función en la base de datos).')
    else setErr('No se pudo crear el acceso. Intenta de nuevo o habla con tu empresa.')
  }

  return (
    <PantallaAcceso maxW="max-w-sm">
        <div className="flex justify-center">
          {empresa?.logo_url
            ? <img src={empresa.logo_url} alt={empresa.nombre} className="h-16 w-auto max-w-[220px] object-contain" />
            : <div className="grid h-16 w-16 place-items-center rounded-2xl text-2xl font-extrabold text-white" style={{ background: empresa?.color_primario || '#16a34a' }}>{(empresa?.nombre || 'E')[0]}</div>}
        </div>
        <h1 className="mt-4 text-center font-display text-lg font-extrabold text-ink">{empresa?.nombre}</h1>
        <p className="mb-4 text-center text-sm text-ink-soft">Ingresa a tu cuenta</p>

        <InstalarApp empresa={empresa} />

        {!verLogin ? (
          <button onClick={() => setVerLogin(true)} className="mt-1 w-full text-center text-xs font-semibold text-ink-faint hover:text-brand-500">
            Ya instalé la app · Ingresar
          </button>
        ) : modo === 'login' ? (
          <>
            <form onSubmit={entrar} className="flex flex-col gap-3">
              <input type="text" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Correo o nombre de usuario" autoComplete="username" required />
              <PasswordInput value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" required />
              {err && <p className="rounded-lg bg-coral-400/15 px-3 py-2 text-sm font-semibold text-coral-500">{err}</p>}
              {info && <p className="rounded-lg bg-mint-500/15 px-3 py-2 text-sm font-semibold text-mint-600">{info}</p>}
              <button className="btn-primary" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</button>
            </form>
            <button type="button" onClick={recuperar} disabled={busy} className="mt-3 w-full text-center text-sm font-semibold text-ink-soft hover:text-brand-500">
              ¿Olvidaste tu contraseña?
            </button>
            <button onClick={() => { setModo('registro'); setErr(''); setInfo('') }} className="mt-2 w-full text-center text-sm font-bold text-brand-600">
              ¿Eres conductor y es tu primera vez? Crear mi acceso
            </button>
          </>
        ) : (
          <>
            <form onSubmit={crearAcceso} className="flex flex-col gap-3">
              <p className="text-xs text-ink-soft">Crea tu acceso con tu <b>documento</b> (debes estar registrado por tu empresa y tener un vehículo asignado).</p>
              <input className="input" inputMode="numeric" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="Número de documento" required />
              <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Tu correo" autoComplete="email" required />
              <input className="input" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="Teléfono (opcional)" autoComplete="tel" />
              <input className="input" value={dir} onChange={(e) => setDir(e.target.value)} placeholder="Dirección (opcional)" autoComplete="street-address" />
              <PasswordInput value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Crea una contraseña" autoComplete="new-password" required />
              {err && <p className="rounded-lg bg-coral-400/15 px-3 py-2 text-sm font-semibold text-coral-500">{err}</p>}
              {info && <p className="rounded-lg bg-mint-500/15 px-3 py-2 text-sm font-semibold text-mint-600">{info}</p>}
              <button className="btn-primary" disabled={busy}>{busy ? 'Creando…' : 'Crear mi acceso'}</button>
            </form>
            <button onClick={() => { setModo('login'); setErr(''); setInfo('') }} className="mt-4 w-full text-center text-sm font-bold text-ink-soft">
              ← Ya tengo acceso · Ingresar
            </button>
          </>
        )}
    </PantallaAcceso>
  )
}

// ---------- INICIO del conductor ----------
const SEEN_KEY = (cid) => `movtek_rutas_vistas_${cid}`
const getSeen = (cid) => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY(cid)) || '[]')) } catch { return new Set() } }
const saveSeen = (cid, ids) => { try { localStorage.setItem(SEEN_KEY(cid), JSON.stringify([...ids])) } catch {} }

function Home({ empresa, user, conductorId, onLogout, conMantenimiento, empresas, empresaActivaId, onCambiarEmpresa }) {
  const { actualizarPassword, nombreUsuario } = useAuth()
  const [vehiculos, setVehiculos] = useState([])
  const [conductor, setConductor] = useState(null)
  const [selId, setSelId] = useState('')
  const [pantalla, setPantalla] = useState('home') // 'home' | 'captura'
  const [seccion, setSeccion] = useState('preop')  // 'preop' | 'rutas'
  const [hoy, setHoy] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [modal, setModal] = useState('')
  const [nuevas, setNuevas] = useState(0)
  const [permiso, setPermiso] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
  const [suscrito, setSuscrito] = useState(null)   // null=desconocido, true/false
  const [avisoMsg, setAvisoMsg] = useState('')

  // ¿Este entorno soporta push REALMENTE? (TWA/Chrome/PWA sí; WebView viejo no).
  // Antes bloqueábamos TODO el APK, pero el APK es un TWA y el push SÍ funciona ahí:
  // por eso nadie quedaba registrado (0 dispositivos). Ahora usamos detección real.
  const puedePush = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
  const subRef = useRef(false)   // evita suscripciones concurrentes (no bloquea reintentos)
  // Bandera local: "este teléfono ya quedó activado bien alguna vez". Evita que la pantalla
  // se "apague" sola por un chequeo momentáneo que no encuentra la suscripción (parpadeo).
  const pushOk = () => { try { return localStorage.getItem('mv_push_ok') === '1' } catch { return false } }
  const marcarPushOk = (v) => { try { v ? localStorage.setItem('mv_push_ok', '1') : localStorage.removeItem('mv_push_ok') } catch {} }

  // Comprueba el estado REAL de los avisos (permiso + suscripción activa).
  // Se re-chequea al volver a la app (p. ej. tras cambiar Ajustes del teléfono).
  // Si el permiso está concedido pero falta la suscripción, la (re)crea en silencio.
  async function revisarAvisos() {
    const p = typeof Notification !== 'undefined' ? Notification.permission : 'denied'
    setPermiso(p)
    if (!puedePush()) { setSuscrito(false); return }
    if (p !== 'granted') { setSuscrito(false); marcarPushOk(false); return }  // sin permiso no hay avisos
    setAvisoMsg('')   // limpia mensajes viejos de "bloqueadas"
    try {
      const reg = await navigator.serviceWorker?.ready
      let sub = await reg?.pushManager?.getSubscription()
      if (!sub && conductor && !subRef.current) {
        // Falta la suscripción (primera vez o se cayó) → la recreamos sin molestar al usuario.
        subRef.current = true
        const r = await activarPushConductor({ empresa, conductor, email: user?.email }).catch(() => null)
        subRef.current = false
        if (r?.ok) marcarPushOk(true)
        sub = await reg?.pushManager?.getSubscription().catch(() => null)
      }
      // NO apagamos los avisos por un chequeo transitorio: si ya quedaron bien (bandera) y el
      // permiso sigue concedido, se mantienen y la suscripción se recrea sola en segundo plano.
      if (sub) { marcarPushOk(true); setSuscrito(true) }
      else setSuscrito(pushOk())
    } catch { setSuscrito(pushOk()) }
  }
  useEffect(() => {
    revisarAvisos()
    const onVis = () => { if (document.visibilityState === 'visible') revisarAvisos() }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [conductor?.id])

  // Pide el permiso de notificaciones AUTOMÁTICAMENTE la primera vez que entra
  // (en Chrome / app instalada, donde el push sí funciona). Así Google pregunta
  // solo "¿Permitir notificaciones?" sin que el conductor tenga que buscar el
  // botón. En el APK (WebView) no se hace: ahí el push no existe y colgaba la app.
  const autoAvisosRef = useRef(false)
  useEffect(() => {
    if (autoAvisosRef.current) return
    if (!conductor?.id) return
    if (!puedePush()) return
    if (Notification.permission !== 'default') return   // ya aceptó o rechazó antes
    try { if (localStorage.getItem('mv_auto_avisos') === '1') return } catch {}   // ya se preguntó una vez
    autoAvisosRef.current = true
    try { localStorage.setItem('mv_auto_avisos', '1') } catch {}
    const t = setTimeout(() => { activarAvisos() }, 1200)   // deja cargar la pantalla antes del aviso
    return () => clearTimeout(t)
  }, [conductor?.id])

  const avisosOk = permiso === 'granted' && (suscrito === true || pushOk())

  // Enviarse una notificación de PRUEBA al propio teléfono (para verificar).
  async function enviarPrueba() {
    if (!conductor?.id) { setAvisoMsg('⚠️ Tu usuario no está vinculado a una ficha de conductor.'); return }
    setAvisoMsg('⏳ Enviando prueba…')
    const r = await probarNotificacion({ conductorId: conductor.id, empresaId: empresa?.id })
    if (!r.ok) setAvisoMsg('⚠️ No se pudo: ' + (r.error || '') + (/(not found|does not exist)/i.test(r.error || '') ? ' (falta desplegar la función notificar-ruta en Supabase)' : ''))
    else if (r.enviados > 0) setAvisoMsg(`✅ Prueba enviada a ${r.enviados} dispositivo(s). Debe llegarte en unos segundos.`)
    else setAvisoMsg('⚠️ 0 dispositivos. Toca "Activar avisos" y vuelve a intentar.')
  }
  const [enlaceCopiado, setEnlaceCopiado] = useState(false)
  async function copiarEnlaceApp() {
    const url = linkAppEmpresa(empresa?.slug || '')
    try { await navigator.clipboard.writeText(url); setEnlaceCopiado(true); setTimeout(() => setEnlaceCopiado(false), 5000) }
    catch { window.prompt('Copia este enlace y ábrelo en Chrome:', url) }
  }
  const rutasIdsRef = useRef([])
  const vehiculo = useMemo(() => vehiculos.find((v) => String(v.id) === String(selId)), [vehiculos, selId])

  // Activación con un toque. Muestra el resultado EN PANTALLA (no solo alert).
  async function activarAvisos() {
    setAvisoMsg('⏳ Activando avisos…')
    try {
      if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        setAvisoMsg('⚠️ Este navegador no soporta notificaciones aquí. En iPhone: Compartir → Agregar a inicio y abre desde el ícono.')
        return
      }
      const r = await Promise.race([
        activarPushConductor({ empresa, conductor, email: user?.email }),
        new Promise((res) => setTimeout(() => res({ ok: false, motivo: 'timeout' }), 40000)),
      ])
      setPermiso(typeof Notification !== 'undefined' ? Notification.permission : 'denied')
      if (r.ok) { setSuscrito(true); marcarPushOk(true) } else revisarAvisos()
      if (r.motivo === 'timeout' || r.motivo === 'sw-timeout') { setAvisoMsg('⚠️ Tardó demasiado. Verifica tu conexión y vuelve a tocar el botón. Si ya diste "Permitir", reintenta.'); return }
      if (r.motivo === 'subscribe-timeout') { setAvisoMsg('⚠️ No se pudo registrar este teléfono para avisos. Suele pasar con mala señal o en teléfonos sin los Servicios de Google (Play Services). Conéctate a wifi e intenta de nuevo; si sigue igual, prueba en otro teléfono.'); return }
      if (r.motivo === 'guardar-timeout') { setAvisoMsg('⚠️ Se registró el teléfono pero no se pudo guardar por la conexión. Revisa el internet y vuelve a tocar el botón.'); return }
      if (r.ok) setAvisoMsg('✅ ¡Avisos activados! Ya puedes recibir notificaciones.')
      else if (r.motivo === 'sin-permiso') setAvisoMsg(
        esStandalone()
          ? '⚠️ Las notificaciones están bloqueadas. Abre los Ajustes del teléfono → Aplicaciones → esta app → Notificaciones (o Permisos) → actívalas. Luego vuelve y toca el botón otra vez.'
          : '⚠️ Permiso bloqueado. Toca el candado 🔒 de la barra → Notificaciones → Permitir, y vuelve a intentar.')
      else if (r.motivo === 'no-soportado') setAvisoMsg('⚠️ No soportado aquí. En iPhone instala la app en inicio primero.')
      else setAvisoMsg('⚠️ No se pudo activar. Detalle: ' + (r.motivo || 'desconocido'))
    } catch (e) {
      setAvisoMsg('⚠️ Error: ' + (e?.message || 'desconocido'))
    }
  }

  async function cargar() {
    setCargando(true)
    // Red de seguridad: si alguna consulta no responde (red lenta/colgada), igual soltamos
    // la pantalla para no quedar pegados en "Cargando tu información…".
    const safety = setTimeout(() => setCargando(false), 12000)
    try {
      const cond = await conductorDeUsuario({ empresaId: empresa.id, conductorId, email: user?.email }).catch(() => null)
      setConductor(cond)
      const vs = await vehiculosDeConductor({ empresaId: empresa.id, conductorId: cond?.id }).catch(() => [])
      setVehiculos(vs)
      // Recuerda el vehículo elegido la última vez (si sigue disponible).
      let guardado = ''
      try { guardado = localStorage.getItem(`movtek_veh_sel_${empresa.id}_${cond?.id || conductorId || ''}`) || '' } catch {}
      const valido = vs.some((v) => String(v.id) === String(guardado)) ? guardado : ''
      setSelId((prev) => prev || valido || (vs.length === 1 ? vs[0].id : ''))
    } finally { clearTimeout(safety); setCargando(false) }
  }
  useEffect(() => { cargar() }, [empresa?.id])

  // Guarda/olvida el vehículo elegido para recordarlo al refrescar.
  function elegirVehiculo(id) {
    setSelId(id)
    try { localStorage.setItem(`movtek_veh_sel_${empresa?.id}_${conductor?.id || conductorId || ''}`, id || '') } catch {}
  }

  async function refrescarHoy() {
    if (!vehiculo) { setHoy(null); return }
    // Cuenta como hecha si CUALQUIER conductor ya hizo la preoperacional de este vehículo hoy
    // (un mismo vehículo lo manejan varios conductores: no se repite la del día).
    const r = await preoperacionalHoy({ empresaId: empresa.id, vehiculoId: vehiculo.id }).catch(() => null)
    setHoy(r)
  }
  useEffect(() => { refrescarHoy() }, [selId, conductor?.id])

  // Rutas nuevas asignadas (badge/aviso).
  useEffect(() => {
    if (!conductor?.id) return
    const h = fechaLocalISO()
    const fin = new Date(h + 'T12:00:00'); fin.setDate(fin.getDate() + 45)
    listRodamiento({ empresaId: empresa.id, conductorId: conductor.id, desde: h, hasta: fin.toISOString().slice(0, 10) })
      .then((rs) => {
        const mine = rs.filter((r) => String(r.conductor_id) === String(conductor.id) && r.estado !== 'cancelado')
        rutasIdsRef.current = mine.map((r) => String(r.id))
        const seen = getSeen(conductor.id)
        setNuevas(mine.filter((r) => !seen.has(String(r.id))).length)
      }).catch(() => {})
  }, [conductor?.id, selId])

  function verRutas() {
    setPantalla('rutas')
    if (conductor?.id) { saveSeen(conductor.id, rutasIdsRef.current); setNuevas(0) }
  }

  useRecordatorio({ pendiente: !hoy && !!vehiculo, empresa })

  if (cargando) return <Pantalla><p style={{ color: 'var(--app-text-soft)' }}>Cargando tu información…</p></Pantalla>

  if (pantalla === 'captura' && vehiculo && conductor) {
    return <PreoperacionalCaptura empresa={empresa} vehiculo={vehiculo} conductor={conductor}
      onCancel={() => setPantalla('home')}
      onDone={() => { setPantalla('home'); refrescarHoy() }} />
  }

  const titulo = (s) => (s || '').toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase())
  const primerNombre = titulo((conductor?.nombres || '').trim().split(/\s+/)[0])
  const primerApellido = titulo((conductor?.apellidos || '').trim().split(/\s+/)[0])
  const nombreCond = (primerNombre || primerApellido) ? `${primerNombre} ${primerApellido}`.trim() : (nombreUsuario || 'Conductor')
  const primary = empresa?.color_primario || '#16a34a'
  // Permisos del CONDUCTOR (configurados en la plataforma). Esta app es de conductor,
  // así que se usan solo los permisos del rol conductor.
  const ver = (to) => moduloHabilitadoUnion(empresa, ['conductor'], to)

  const Header = () => (
    <header className="flex items-center gap-3 px-4 pb-6 pt-3 text-white"
      style={{ background: `linear-gradient(135deg, ${primary} 0%, ${primary} 45%, rgb(var(--brand-600)) 100%)`, borderRadius: '0 0 24px 24px', boxShadow: '0 10px 30px -14px rgb(var(--brand-600))' }}>
      {empresa?.logo_url
        ? <img src={empresa.logo_url} alt="" className="h-9 w-auto max-w-[120px] rounded-lg bg-white/90 object-contain p-0.5 drop-shadow" />
        : <span className="font-display text-lg font-extrabold">{empresa?.nombre}</span>}
      <button onClick={() => setModal('pass')} className="ml-auto rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur" title="Cambiar contraseña">🔑</button>
      <SelectorEmpresaApp empresas={empresas} empresaActivaId={empresaActivaId} onCambiarEmpresa={onCambiarEmpresa} />
      <BotonVolverRol />
      <button onClick={onLogout} className="rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur">Salir</button>
    </header>
  )

  // --- Pantalla: Mis rutas (programación del conductor) ---
  if (pantalla === 'rutas') {
    return (
      <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
        <Header />
        <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
          <button onClick={() => setPantalla('home')} className="mb-3 text-sm font-semibold" style={{ color: 'var(--app-text-soft)' }}>← Volver</button>
          <h1 className="mb-3 font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>🗓️ Mis rutas</h1>
          <MiProgramacion empresa={empresa} conductor={conductor} vehiculos={vehiculos} primary={primary} />
        </div>
        {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
      </div>
    )
  }

  // --- Pantalla: Documentos del vehículo ---
  if (pantalla === 'documentos') {
    return <DocumentosApp empresa={empresa} vehiculos={vehiculos} usuario={nombreCond} rol="conductor" primary={primary} onBack={() => setPantalla('home')} />
  }
  if (pantalla === 'reportes') {
    return <ReportesAppRO primary={primary} onBack={() => setPantalla('home')} />
  }

  // --- Pantalla: Mantenimiento ---
  // El técnico de mantenimiento ve todo; el conductor "normal" (con permiso) solo registra
  // y consulta los mantenimientos de SUS vehículos, no puede agendar/asignar.
  if (pantalla === 'mantenimiento') {
    return <PanelMantenimiento empresa={empresa} onBack={() => setPantalla('home')}
      soloRegistrar={!conMantenimiento} vehiculoIds={conMantenimiento ? null : vehiculos.map((v) => v.id)} />
  }

  // --- Pantalla: elegir vehículo antes de entrar ---
  if (vehiculos.length > 0 && !selId) {
    return (
      <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
        <Header />
        <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
          <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Hola, {nombreCond}</p>
          <h1 className="mb-1 font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>Elige tu vehículo</h1>
          <p className="mb-4 text-sm" style={{ color: 'var(--app-text-soft)' }}>Selecciona con cuál vas a trabajar hoy.</p>
          <div className="flex flex-col gap-3">
            {vehiculos.map((v) => (
              <button key={v.id} onClick={() => elegirVehiculo(v.id)} className="rounded-2xl border px-5 py-4 text-left"
                style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                <span className="block font-display text-xl font-extrabold" style={{ color: 'var(--app-text)' }}>{v.placa}</span>
                <span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>{v.marca} {v.modelo} · Móvil {v.numero_interno || '—'}</span>
              </button>
            ))}
          </div>
          <div className="mt-4"><InstalarApp empresa={empresa} /></div>
        </div>
        {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
      </div>
    )
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <Header />
      <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
        <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Hola,</p>
        <h1 className="font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>{nombreCond}</h1>

        <BannerAvisos empresaId={empresa?.id} rol="conductor" className="mt-4" />

        {!conductor && (
          <p className="mt-2 rounded-xl px-4 py-2.5 text-sm" style={{ background: '#2a2410', color: '#f5d98a' }}>
            Tu usuario no está vinculado a una ficha de conductor. Pídele a tu empresa que la asocie.
          </p>
        )}

        {vehiculos.length === 0 ? (
          <p className="mt-4 rounded-xl px-4 py-3 text-sm" style={{ background: '#2a1414', color: '#f5a3a3' }}>No tienes vehículos activos asignados. Avisa a tu empresa.</p>
        ) : (
          <>
            {/* Vehículo activo + cambiar */}
            {vehiculo && (
              <div className="mt-3 flex items-center gap-2 rounded-xl px-4 py-2.5" style={{ background: 'var(--app-surface-2)', border: '1px solid rgb(var(--brand-400))' }}>
                <span className="font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>🚍 {vehiculo.placa}</span>
                <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>Móvil {vehiculo.numero_interno || '—'}</span>
                {vehiculos.length > 1 && <button onClick={() => elegirVehiculo('')} className="ml-auto rounded-lg px-2.5 py-1 text-xs font-bold" style={{ background: 'rgb(var(--brand-600))', color: 'var(--on-brand-600)' }}>Cambiar</button>}
              </div>
            )}

            {/* Secciones (cada tarjeta lleva directo a su acción). Respetan los permisos del conductor. */}
            <div className="mt-5 flex flex-col gap-3">
              {ver('/preoperacionales') && (
                <button onClick={() => setPantalla('captura')} disabled={!vehiculo || !conductor}
                  className="flex items-center gap-4 rounded-2xl px-5 py-5 text-left disabled:opacity-50"
                  style={{ background: `linear-gradient(135deg, ${primary}, rgb(var(--brand-400)))`, color: 'var(--on-brand-500)', boxShadow: `0 12px 26px -12px ${primary}` }}>
                  <span className="text-3xl">📋</span>
                  <span><span className="block font-display text-lg font-extrabold">Preoperacional</span><span className="block text-sm opacity-80" style={{ color: 'var(--on-brand-500)' }}>Registrar el día (operaciones, taller o descanso)</span></span>
                </button>
              )}
              {ver('/rodamiento') && (
                <button onClick={verRutas} className="relative flex items-center gap-4 rounded-2xl border px-5 py-5 text-left"
                  style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
                  <span className="text-3xl">🗓️</span>
                  <span><span className="block font-display text-lg font-extrabold">Mis rutas</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Recorridos asignados</span></span>
                  {nuevas > 0 && <span className="absolute right-3 top-3 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white" style={{ background: '#ef4444' }}>{nuevas}</span>}
                </button>
              )}
              {ver('/vehiculos') && (
                <button onClick={() => setPantalla('documentos')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left"
                  style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
                  <span className="text-3xl">📄</span>
                  <span><span className="block font-display text-lg font-extrabold">Documentos</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Sube SOAT, tecnomecánica, pólizas…</span></span>
                </button>
              )}
              {ver('/reportes') && (
                <button onClick={() => setPantalla('reportes')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left"
                  style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
                  <span className="text-3xl">📊</span>
                  <span><span className="block font-display text-lg font-extrabold">Reportes</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Vencimientos de tu vehículo</span></span>
                </button>
              )}
              {(conMantenimiento || ver('/mantenimiento')) && (
                <button onClick={() => setPantalla('mantenimiento')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left"
                  style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
                  <span className="text-3xl">🔧</span>
                  <span><span className="block font-display text-lg font-extrabold">Mantenimiento</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>{conMantenimiento ? 'Preoperacional y ficha de mantenimientos' : 'Registra y consulta los mantenimientos de tu vehículo'}</span></span>
                </button>
              )}
            </div>

            {/* Estado del día */}
            {hoy ? (
              <div className="mt-4 rounded-xl px-4 py-3 text-sm font-semibold"
                style={hoy.tipo === TIPO.PREOP ? { background: '#d1fae5', color: '#065f46' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
                {hoy.tipo === TIPO.PREOP && `✅ Preoperacional ya hecha hoy${hoy.conductor_nombre ? ` por ${hoy.conductor_nombre}` : ''}${hoy.hora ? ` (${hoy.hora})` : ''}.`}
                {hoy.tipo === TIPO.TALLER && `🔧 Este vehículo está EN TALLER hoy${hoy.conductor_nombre ? ` (lo reportó ${hoy.conductor_nombre})` : ''}.`}
                {hoy.tipo === TIPO.DESCANSO && `🛌 Este vehículo está EN DESCANSO hoy${hoy.conductor_nombre ? ` (lo reportó ${hoy.conductor_nombre})` : ''}.`}
              </div>
            ) : (
              <div className="mt-4 rounded-xl px-4 py-3 text-sm font-semibold" style={{ background: '#2a2410', color: '#f5d98a' }}>
                ⏰ Aún no has registrado el día.
              </div>
            )}
            {/* Recordatorio de activar avisos (abajo, mientras no estén activos). No bloquea. */}
            {!avisosOk && (
              <div className="mt-4 rounded-2xl px-4 py-3.5" style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)' }}>
                <p className="text-sm font-extrabold" style={{ color: 'var(--app-text)' }}>🔔 Activa los avisos de tus rutas</p>
                {!puedePush() ? (
                  <>
                    <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>Para que te lleguen al teléfono, abre la app <b>en Chrome</b> y actívalos (una sola vez). El aviso de ruta también te llega por <b>correo</b>.</p>
                    <button onClick={abrirEnChrome} className="mt-2.5 w-full rounded-xl py-2.5 text-sm font-extrabold" style={{ background: primary, color: 'var(--on-brand-500)' }}>Abrir en Chrome y activar</button>
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>Tócalo y luego "Permitir" para no perderte ninguna ruta asignada.</p>
                    <button onClick={activarAvisos} className="mt-2.5 w-full rounded-xl py-2.5 text-sm font-extrabold" style={{ background: primary, color: 'var(--on-brand-500)' }}>Activar avisos ahora</button>
                    {avisoMsg && <p className="mt-2 rounded-lg px-3 py-2 text-xs font-semibold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>{avisoMsg}</p>}
                  </>
                )}
              </div>
            )}
            {/* Confirmación cuando ya están activados. */}
            {avisosOk && (
              <div className="mt-4 rounded-xl px-4 py-3" style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)' }}>
                <p className="text-sm font-bold" style={{ color: 'var(--app-text)' }}>🔔 Avisos activados en este teléfono</p>
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>Te llegará una notificación cuando te asignen una ruta nueva.</p>
                <button onClick={enviarPrueba} className="mt-2 rounded-lg px-3 py-1.5 text-xs font-bold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>Enviar prueba</button>
                {avisoMsg && <p className="mt-2 rounded-lg px-3 py-2 text-xs font-semibold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>{avisoMsg}</p>}
              </div>
            )}
            <div className="mt-4"><InstalarApp empresa={empresa} /></div>
            <div className="mt-4"><SelectorTema /></div>
          </>
        )}
      </div>

      {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
    </div>
  )
}

// Modal para que el conductor cambie su contraseña (ya está dentro de la app).
// Rutas del conductor (plan de rodamiento) Hoy/Semana/Mes + alertas de mantenimiento de sus vehículos.
function MiProgramacion({ empresa, conductor, vehiculos, primary }) {
  const [vista, setVista] = useState('hoy')
  const [estadoF, setEstadoF] = useState('todos')   // todos | pendiente | realizado | cancelado
  const [rodas, setRodas] = useState([])
  const [alertas, setAlertas] = useState([])
  const [accion, setAccion] = useState(null)   // { tipo:'iniciar'|'terminar'|'cancelar', servicio }
  const [verMapa, setVerMapa] = useState(null)  // servicio cuyo recorrido se muestra en el mapa
  const hoyISO = fechaLocalISO()
  const ahoraHHMM = new Date().toTimeString().slice(0, 5)
  const watchRef = useRef(null)
  const trackRef = useRef({ id: null, pts: [] })
  const lastSentRef = useRef(0)   // última vez que se envió la posición en vivo
  const [kmVivo, setKmVivo] = useState('')   // km recorridos por GPS del servicio en curso (en vivo)

  const rangos = useMemo(() => {
    const d = new Date(hoyISO + 'T12:00:00')
    const isod = (x) => fechaLocalISO(x)
    const off = (d.getDay() + 6) % 7
    const lun = new Date(d); lun.setDate(d.getDate() - off)
    const dom = new Date(lun); dom.setDate(lun.getDate() + 6)
    const m1 = new Date(d.getFullYear(), d.getMonth(), 1)
    const m2 = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    const a1 = new Date(d.getFullYear(), 0, 1)
    const a2 = new Date(d.getFullYear(), 11, 31)
    return { hoy: [hoyISO, hoyISO], semana: [isod(lun), isod(dom)], mes: [isod(m1), isod(m2)], anio: [isod(a1), isod(a2)] }
  }, [hoyISO])

  async function cargarRodas() {
    if (!conductor?.id) return
    // Carga todo el año para poder filtrar por día/semana/mes/año sin volver a consultar.
    const rs = await listRodamiento({ empresaId: empresa?.id, conductorId: conductor.id, desde: rangos.anio[0], hasta: rangos.anio[1] }).catch(() => [])
    setRodas(rs.filter((r) => String(r.conductor_id) === String(conductor.id)))
  }
  useEffect(() => {
    cargarRodas()
    const ids = new Set(vehiculos.map((v) => String(v.id)))
    listMantPlan({ empresaId: empresa?.id })
      .then((ps) => setAlertas(ps.filter((p) => ids.has(String(p.vehiculo_id))).map((p) => ({ ...p, _est: estadoMantenimiento(p) })).filter((p) => p._est !== 'ok')))
      .catch(() => setAlertas([]))
  }, [conductor?.id, empresa?.id])

  // Servicio actualmente EN CURSO hoy (tiene hora de inicio, sin terminar ni cancelar).
  const activo = rodas.find((r) => r.hora_inicio && !r.hora_final && r.estado !== 'cancelado' && r.fecha === hoyISO)

  // Mientras hay un servicio EN CURSO, graba el recorrido con el GPS del celular.
  // Cada punto se guarda en localStorage para no perderlo si se cierra la app.
  useEffect(() => {
    if (!activo?.id || typeof navigator === 'undefined' || !navigator.geolocation) return
    const id = activo.id
    trackRef.current = { id, pts: leerTrack(id) }   // retoma lo ya grabado (si se reabrió la app)
    lastSentRef.current = 0                          // fuerza enviar la posición en vivo de inmediato
    setKmVivo(distanciaGps(trackRef.current.pts))   // km ya acumulados (si se reabrió la app)
    const onPos = (pos) => {
      const c = pos && pos.coords
      if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return
      const p = { lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6), t: Date.now() }
      // Seguimiento EN VIVO: envía la posición al servidor según el ajuste GPS_SEGUNDOS.
      if (p.t - (lastSentRef.current || 0) >= GPS_INTERVALO_MS) {
        lastSentRef.current = p.t
        actualizarPosicionRuta(id, p)
      }
      const pts = trackRef.current.pts
      const last = pts[pts.length - 1]
      // Guarda un punto nuevo solo si se movió >20 m o pasaron >15 s (evita listas enormes).
      const mover = !last || distanciaMetros(last, p) > 20 || (p.t - (last.t || 0)) > 15000
      if (!mover) return
      if (pts.length < 6000) { pts.push(p); guardarTrack(id, pts); setKmVivo(distanciaGps(pts)) }
    }
    const opts = { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 }
    navigator.geolocation.getCurrentPosition(onPos, () => {}, opts)
    watchRef.current = navigator.geolocation.watchPosition(onPos, () => {}, opts)
    return () => {
      if (watchRef.current != null) { try { navigator.geolocation.clearWatch(watchRef.current) } catch {} ; watchRef.current = null }
    }
  }, [activo?.id])

  const estadoDe = (r) => {
    if (r.estado === 'cancelado') return 'cancelado'
    return r.hora_final ? 'realizado' : 'pendiente'
  }
  // ¿Se puede iniciar? SOLO el mismo día de la ruta (ni antes ni después).
  // Si tiene hora asignada, además debe haber llegado esa hora.
  const yaInicioServicio = (r) => {
    if (r.fecha !== hoyISO) return false   // solo el mismo día
    const h = (r.hora_inicial || '').slice(0, 5)
    if (!h) return true
    return h <= ahoraHHMM
  }

  if (!conductor?.id) return null
  const [d1, d2] = rangos[vista]
  const items = rodas
    .filter((r) => r.fecha >= d1 && r.fecha <= d2)
    .filter((r) => estadoF === 'todos' || estadoDe(r) === estadoF)
    .sort((a, b) => (a.fecha + (a.turno || '')).localeCompare(b.fecha + (b.turno || '')))
  const fechaCorta = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es', { weekday: 'short', day: '2-digit', month: 'short' })
  const nVenc = alertas.filter((a) => a._est === 'vencido').length
  const nProx = alertas.filter((a) => a._est === 'proximo').length

  // ▶ Iniciar: arranca el servicio de inmediato (sin pedir odómetro). La hora de inicio es
  // la del momento y el kilometraje se cuenta solo con el GPS desde 0.
  async function iniciarRoda(r) {
    const ahora = new Date().toTimeString().slice(0, 5)
    limpiarTrack(r.id); trackRef.current = { id: r.id, pts: [] }; setKmVivo('')
    try {
      await saveRodamiento({ ...r, hora_inicio: ahora, estado: 'en_curso' })
      await cargarRodas()
    } catch (e) {
      alert('No se pudo iniciar el servicio.\n' + (e?.message || 'Revisa tu conexión e inténtalo otra vez.'))
    }
  }

  async function guardarAccion({ motivo, novedad, regreso, regresoFecha }) {
    const s = accion.servicio
    try {
      if (accion.tipo === 'terminar') {
        const horaFin = new Date().toTimeString().slice(0, 5)
        // El tiempo se mide desde la hora REAL de inicio (si la hay); si no, desde la asignada.
        const desde = s.hora_inicio || s.hora_inicial
        // Recorrido GPS grabado durante el servicio (del buffer en memoria o de localStorage).
        const track = (trackRef.current.id === s.id ? trackRef.current.pts : leerTrack(s.id)) || []
        const kmGps = distanciaGps(track)
        await saveRodamiento({
          ...s, hora_final: horaFin, estado: 'completado', novedad: novedad || '',
          tiempo: tiempoRecorrido(desde, horaFin),
          // El kilometraje del servicio es el recorrido medido por GPS (arrancó en 0).
          km_recorrido: kmGps === '' ? null : kmGps,
          recorrido_gps: track.length ? track : null, km_gps: kmGps === '' ? null : kmGps,
        })
        limpiarTrack(s.id); trackRef.current = { id: null, pts: [] }; setKmVivo('')
        // Si el conductor indicó que hubo viaje de regreso, se genera la ruta de vuelta
        // en el mismo día o en la fecha que haya elegido (reemplazando la que hubiera ese día).
        if (regreso) {
          try {
            const nr = await generarRetorno(s, { fecha: regresoFecha || s.fecha })
            if (!nr) alert('El servicio se terminó. No se creó la ruta de regreso (ya existía una en esa fecha).')
            else if (regresoFecha && regresoFecha !== s.fecha) alert('✓ Ruta de regreso creada para el ' + regresoFecha + '.')
          } catch (e) {
            alert('El servicio se terminó, pero NO se pudo crear la ruta de regreso.\n' + (e?.message || 'Revisa tu conexión.'))
          }
        }
      } else {
        await saveRodamiento({ ...s, estado: 'cancelado', motivo_cancelacion: motivo || '' })
        limpiarTrack(s.id)
      }
      setAccion(null); await cargarRodas()
    } catch (e) {
      alert('No se pudo guardar.\n' + (e?.message || 'Revisa tu conexión e inténtalo otra vez.'))
    }
  }

  return (
    <div className="mt-6">
      {alertas.length > 0 && (
        <div className="mb-3 rounded-xl px-4 py-3 text-sm" style={{ background: '#2a2410', color: '#f5d98a' }}>
          🔧 <b>Mantenimiento:</b> {nVenc} vencido(s){nProx ? `, ${nProx} próximo(s)` : ''}.
          <ul className="mt-1 list-disc pl-5 text-xs">
            {alertas.slice(0, 4).map((a) => <li key={a.id}>{a.placa}: {a.tipo}{a.proxima_fecha ? ` (${a.proxima_fecha})` : ''}</li>)}
          </ul>
        </div>
      )}

      <p className="mb-2 text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--app-text-soft)' }}>Mis rutas</p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {[['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']].map(([v, l]) => (
          <button key={v} onClick={() => setVista(v)} className="rounded-lg px-3 py-1.5 text-xs font-bold"
            style={vista === v ? { background: primary, color: 'var(--on-brand-500)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>{l}</button>
        ))}
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {[['todos', 'Todas'], ['pendiente', 'Pendientes'], ['realizado', 'Realizadas'], ['cancelado', 'Canceladas']].map(([v, l]) => (
          <button key={v} onClick={() => setEstadoF(v)} className="rounded-lg px-2.5 py-1 text-[11px] font-bold"
            style={estadoF === v ? { background: 'rgb(var(--brand-600))', color: 'var(--on-brand-600)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>{l}</button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
          No hay rutas {estadoF !== 'todos' ? ({ pendiente: 'pendientes', realizado: 'realizadas', cancelado: 'canceladas' }[estadoF]) + ' ' : ''}{vista === 'hoy' ? 'para hoy' : vista === 'semana' ? 'esta semana' : vista === 'mes' ? 'este mes' : 'este año'}.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((r) => {
            const hora = (r.hora_inicial || '').slice(0, 5)     // hora asignada
            const horaI = (r.hora_inicio || '').slice(0, 5)      // hora real de inicio
            const horaF = (r.hora_final || '').slice(0, 5)       // hora final
            const cancelado = r.estado === 'cancelado'
            const completado = !!horaF && !cancelado
            const iniciado = !!horaI && !completado && !cancelado
            const pendiente = !completado && !cancelado
            return (
              <div key={r.id} className="rounded-xl px-3 py-2.5" style={{ background: cancelado ? '#241515' : 'var(--app-surface)', border: `1px solid ${cancelado ? '#4a2a2a' : iniciado ? '#2a5a3a' : 'var(--app-line)'}` }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold capitalize" style={{ color: 'var(--app-text-soft)' }}>{fechaCorta(r.fecha)}{r.descripcion ? ` · ${r.descripcion}` : ''}</span>
                  {hora && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums" style={{ background: 'rgba(var(--brand-500),.20)', color: 'rgb(var(--brand-200))' }}>Asignada {hora}</span>}
                </div>
                <p className="font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>{r.ruta || 'Sin ruta'}{r.auto && <span className="ml-2 align-middle rounded-full px-1.5 py-0.5 text-[9px] font-bold" style={{ background: 'rgba(var(--brand-500),.20)', color: 'rgb(var(--brand-200))' }}>⚙️ AUTO</span>}</p>
                {(r.origen || r.destino) && <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>{r.origen || '—'} → {r.destino || '—'}</p>}
                <p className="text-[11px]" style={{ color: 'var(--app-text-soft)' }}>{[r.placa, r.empresa_cliente].filter(Boolean).join(' · ')}</p>

                {/* Tiempos reales */}
                {(horaI || horaF) && (
                  <p className="mt-1 text-[11px] tabular-nums" style={{ color: 'var(--app-text-soft)' }}>
                    {horaI && <>▶ Inició <b style={{ color: '#15803d' }}>{horaI}</b></>}
                    {horaF && <> · ⏹ Terminó <b style={{ color: '#15803d' }}>{horaF}</b></>}
                  </p>
                )}

                {iniciado && (
                  <p className="mt-0.5 text-[11px] font-bold" style={{ color: '#15803d' }}>
                    📍 Grabando recorrido…{r.id === activo?.id && kmVivo !== '' ? <> · <b>{Number(kmVivo).toLocaleString('es-CO')} km</b></> : ''} (mantén la app abierta)
                  </p>
                )}

                {completado && <p className="mt-1 text-xs font-bold" style={{ color: '#15803d' }}>✓ Terminado{r.tiempo ? ` · ${r.tiempo}` : ''}{(r.km_recorrido ?? r.km_gps) != null && (r.km_recorrido ?? r.km_gps) !== '' ? ` · ${Number(r.km_recorrido ?? r.km_gps).toLocaleString('es-CO')} km` : ''}</p>}
                {completado && Array.isArray(r.recorrido_gps) && r.recorrido_gps.length > 1 && (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <button onClick={() => setVerMapa(r)} className="rounded-lg px-2.5 py-1 text-[11px] font-extrabold" style={{ background: 'rgba(var(--brand-500),.18)', color: 'rgb(var(--brand-200))' }}>🗺️ Ver recorrido</button>
                    {r.km_gps != null && r.km_gps !== '' && <span className="text-[11px] tabular-nums" style={{ color: 'var(--app-text-soft)' }}>· {Number(r.km_gps).toLocaleString('es-CO')} km por GPS</span>}
                  </div>
                )}
                {cancelado && <p className="mt-1 text-xs font-bold" style={{ color: '#dc2626' }}>✕ No realizado{r.motivo_cancelacion ? ` · ${r.motivo_cancelacion}` : ''}</p>}

                {pendiente && !iniciado && (() => {
                  const puedeIniciar = yaInicioServicio(r)
                  return (
                    <>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => puedeIniciar && iniciarRoda(r)} disabled={!puedeIniciar}
                          className="flex-1 rounded-lg py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-40"
                          style={{ background: 'linear-gradient(135deg,rgb(var(--brand-400)),rgb(var(--brand-400)))', color: 'var(--on-brand-400)' }}>▶ Iniciar</button>
                        <button onClick={() => setAccion({ tipo: 'cancelar', servicio: r })} className="flex-1 rounded-lg py-2 text-xs font-extrabold text-white" style={{ background: '#7a2e2e' }}>✕ No pude</button>
                      </div>
                      {!puedeIniciar && (
                        <p className="mt-1 text-[10px] font-semibold" style={{ color: '#b45309' }}>
                          {r.fecha > hoyISO ? `⏳ Esta ruta es del ${fechaCorta(r.fecha)}. Solo podrás iniciarla ese día.`
                            : r.fecha < hoyISO ? `⏳ Esta ruta era del ${fechaCorta(r.fecha)}; ya pasó el día.`
                            : `⏳ Podrás iniciar a partir de las ${hora}.`}
                        </p>
                      )}
                    </>
                  )
                })()}

                {iniciado && (
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => setAccion({ tipo: 'terminar', servicio: r })}
                      className="flex-1 rounded-lg py-2 text-xs font-extrabold" style={{ background: 'linear-gradient(135deg,rgb(var(--brand-400)),rgb(var(--brand-400)))', color: 'var(--on-brand-400)' }}>✓ Terminé</button>
                    <button onClick={() => setAccion({ tipo: 'cancelar', servicio: r })} className="flex-1 rounded-lg py-2 text-xs font-extrabold text-white" style={{ background: '#7a2e2e' }}>✕ No pude</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {accion && <ModalAccionServicio accion={accion} onClose={() => setAccion(null)} onSave={guardarAccion} />}
      {verMapa && <ModalDetalleRuta ruta={verMapa} onClose={() => setVerMapa(null)} />}
    </div>
  )
}

// Modal del conductor: terminar servicio (hora fin) o cancelar con motivo.
// Detalle de una ruta en el teléfono: tarjeta con mapa del recorrido + recuadros
// (km por GPS, duración, inició, terminó), igual que en la plataforma.
function ModalDetalleRuta({ ruta, onClose }) {
  const pts = ruta.recorrido_gps || []
  const fechaCorta = (iso) => { try { return new Date(iso + 'T12:00:00').toLocaleDateString('es', { weekday: 'short', day: '2-digit', month: 'short' }) } catch { return iso || '' } }
  const km = ruta.km_recorrido != null && ruta.km_recorrido !== '' ? ruta.km_recorrido : ruta.km_gps
  const fmtKm = (km != null && km !== '') ? `${Number(km).toLocaleString('es-CO')} km` : '—'
  const dur = ruta.tiempo || tiempoRecorrido(ruta.hora_inicio, ruta.hora_final) || '—'
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 sm:place-items-center" onClick={onClose}>
      <div className="w-full rounded-t-3xl p-4 sm:max-w-lg sm:rounded-3xl" style={{ background: 'var(--app-surface)', color: 'var(--app-text)' }} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-extrabold">🗺️ {ruta.ruta || 'Recorrido'}</h2>
            <p className="text-xs capitalize" style={{ color: 'var(--app-text-soft)' }}>{fechaCorta(ruta.fecha)}{ruta.turno ? ` · turno ${ruta.turno}` : ''}</p>
          </div>
          <button onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm font-bold" style={{ color: 'var(--app-text-soft)' }}>✕</button>
        </div>
        <div className="relative overflow-hidden rounded-2xl">
          {pts.length > 0 && (
            <span className="absolute left-3 top-3 z-[500] rounded-full px-2.5 py-1 text-[11px] font-bold text-white" style={{ background: 'rgba(16,185,129,.95)' }}>● Recorrido grabado</span>
          )}
          <Suspense fallback={<div className="grid h-[240px] place-items-center text-sm" style={{ color: 'var(--app-text-soft)' }}>Cargando mapa…</div>}>
            {pts.length > 0
              ? <MapaRecorrido puntos={pts} alto={240} />
              : <div className="grid h-[240px] place-items-center px-6 text-center text-sm" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text-soft)' }}>Sin recorrido grabado. Se dibuja cuando se hace el servicio con el GPS del celular activo.</div>}
          </Suspense>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <TileApp label="KM POR GPS" valor={fmtKm} />
          <TileApp label="DURACIÓN" valor={dur} />
          <TileApp label="INICIÓ" valor={ruta.hora_inicio || '—'} />
          <TileApp label="TERMINÓ" valor={ruta.hora_final || '—'} />
        </div>
        <p className="mt-3 text-[11px]" style={{ color: 'var(--app-text-soft)' }}>Línea trazada con los puntos GPS del celular durante el servicio. La distancia es una estimación.</p>
      </div>
    </div>
  )
}

function TileApp({ label, valor }) {
  return (
    <div className="rounded-xl p-3" style={{ background: 'var(--app-surface-2)' }}>
      <p className="text-[10px] font-bold tracking-wide" style={{ color: 'var(--app-text-soft)' }}>{label}</p>
      <p className="mt-0.5 font-display text-lg font-extrabold tabular-nums">{valor}</p>
    </div>
  )
}

function ModalAccionServicio({ accion, onClose, onSave }) {
  const esTerminar = accion.tipo === 'terminar'
  const [motivo, setMotivo] = useState('')
  const [huboNovedad, setHuboNovedad] = useState(null)   // null | true | false
  const [novedad, setNovedad] = useState('')
  const [regreso, setRegreso] = useState(null)   // null | true | false
  const [regMismoDia, setRegMismoDia] = useState(null) // null | true | false
  const [regFecha, setRegFecha] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const s = accion.servicio
  const metro = esAreaMetropolitana(s.destino) || esAreaMetropolitana(s.origen)
  // Solo las rutas creadas por un FUEC preguntan por la ruta de regreso.
  const esFuec = !!(s.fuec_id || s.auto)

  async function confirmar() {
    setErr('')
    let regresoFecha = s.fecha
    if (esTerminar) {
      if (huboNovedad === null) { setErr('Indica si hubo alguna novedad.'); return }
      if (huboNovedad && !novedad.trim()) { setErr('Describe la novedad que tuviste.'); return }
      if (esFuec && regreso === null) { setErr('Indica si esta ruta tiene ruta de regreso.'); return }
      if (esFuec && regreso === true) {
        if (regMismoDia === null) { setErr('Indica si el regreso es el mismo día u otro día.'); return }
        if (regMismoDia === false) {
          if (!regFecha) { setErr('Elige la fecha del regreso.'); return }
          if (regFecha < s.fecha) { setErr('La fecha del regreso no puede ser antes de la ida.'); return }
          regresoFecha = regFecha
        }
      }
    } else {
      if (!motivo.trim()) { setErr('El motivo es obligatorio para marcar "No pude".'); return }
    }
    setBusy(true)
    await onSave({
      motivo, novedad: huboNovedad ? novedad.trim() : '',
      regreso: (esTerminar && esFuec) ? !!regreso : undefined,
      regresoFecha: (esTerminar && esFuec && regreso) ? regresoFecha : undefined,
    })
    setBusy(false)
  }

  const titulo = esTerminar ? '✓ Terminar servicio' : '✕ No pude terminar'
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 sm:place-items-center" onClick={onClose}>
      <div className="w-full rounded-t-3xl bg-white p-5 sm:max-w-sm sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg font-extrabold text-ink">{titulo}</h2>
        <p className="mt-0.5 text-sm text-ink-soft">{s.ruta}{s.hora_inicio ? ` · inició ${(s.hora_inicio || '').slice(0, 5)}` : (s.hora_inicial ? ` · asignada ${(s.hora_inicial || '').slice(0, 5)}` : '')}</p>
        {esTerminar ? (
          <>
            <p className="mt-3 rounded-lg px-3 py-2 text-xs font-semibold" style={{ background: '#d1fae5', color: '#065f46' }}>
              🕒 La hora de finalización se registra automáticamente. El kilometraje se calcula solo con el GPS del recorrido.
            </p>
            <div className="mt-4">
              <label className="label">¿Hubo alguna novedad en el recorrido?</label>
              <div className="mt-1 flex gap-2">
                <button type="button" onClick={() => setHuboNovedad(false)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${huboNovedad === false ? 'bg-brand-600 text-white' : 'bg-cloud text-ink-soft'}`}>No</button>
                <button type="button" onClick={() => setHuboNovedad(true)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${huboNovedad === true ? 'bg-amber-500 text-white' : 'bg-cloud text-ink-soft'}`}>Sí</button>
              </div>
            </div>
            {huboNovedad === true && (
              <div className="mt-3">
                <label className="label">Describe la novedad</label>
                <textarea className="input mt-1 h-24" value={novedad} onChange={(e) => setNovedad(e.target.value)} placeholder="Ej. retraso por trancón, pasajero enfermo, vía cerrada…" />
              </div>
            )}
            {esFuec && <div className="mt-4">
              <label className="label">¿Esta ruta tiene ruta de regreso?</label>
              <div className="mt-1 flex gap-2">
                <button type="button" onClick={() => setRegreso(false)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${regreso === false ? 'bg-brand-600 text-white' : 'bg-cloud text-ink-soft'}`}>No</button>
                <button type="button" onClick={() => setRegreso(true)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${regreso === true ? 'bg-brand-600 text-white' : 'bg-cloud text-ink-soft'}`}>Sí</button>
              </div>
              {regreso === true && (
                <>
                  <p className="mt-1 text-[11px] text-ink-faint">
                    {metro
                      ? <>Se creará la ruta de regreso con el <b>mismo inicio y destino</b> (destino área metropolitana).</>
                      : <>Se creará la ruta de regreso <b>invirtiendo</b> origen y destino, lista para iniciar.</>}
                  </p>
                  <div className="mt-3">
                    <label className="label">¿El regreso es el mismo día u otro día?</label>
                    <div className="mt-1 flex gap-2">
                      <button type="button" onClick={() => setRegMismoDia(true)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${regMismoDia === true ? 'bg-brand-600 text-white' : 'bg-cloud text-ink-soft'}`}>Mismo día</button>
                      <button type="button" onClick={() => setRegMismoDia(false)} className={`flex-1 rounded-lg py-2 text-sm font-bold ${regMismoDia === false ? 'bg-brand-600 text-white' : 'bg-cloud text-ink-soft'}`}>Otro día</button>
                    </div>
                  </div>
                  {regMismoDia === false && (
                    <div className="mt-3">
                      <label className="label">Fecha del regreso</label>
                      <input type="date" className="input mt-1" min={s.fecha} value={regFecha} onChange={(e) => setRegFecha(e.target.value)} />
                      <p className="mt-1 text-[11px] text-ink-faint">Si ese día ya hay una ruta programada de este FUEC, se reemplaza por la de regreso.</p>
                    </div>
                  )}
                </>
              )}
            </div>}
          </>
        ) : (
          <div className="mt-4">
            <label className="label">Motivo (por qué no se pudo terminar) <span className="text-coral-500">*</span></label>
            <textarea className="input mt-1 h-24" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. daño mecánico, accidente, no se presentó el personal…" />
          </div>
        )}
        {err && <p className="mt-2 rounded-lg bg-coral-400/15 px-3 py-2 text-xs font-semibold text-coral-600">{err}</p>}
        <div className="mt-4 flex gap-2">
          <button onClick={onClose} className="btn-ghost flex-1">Cancelar</button>
          <button onClick={confirmar} disabled={busy} className="btn-primary flex-1">{busy ? 'Guardando…' : esTerminar ? 'Terminar' : 'Enviar'}</button>
        </div>
      </div>
    </div>
  )
}

// Fecha ISO -> días que faltan (negativo = vencido). null si no hay fecha válida.
function diasHastaISO(iso) {
  if (!iso) return null
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return null
  const f = new Date(y, m - 1, d); f.setHours(0, 0, 0, 0)
  const h = new Date(); h.setHours(0, 0, 0, 0)
  return Math.round((f - h) / 86400000)
}
const fmtDMY = (iso) => iso ? String(iso).split('-').reverse().join('/') : '—'

// Una fila "Documento · fecha · estado" con color según vencimiento.
function DocEstado({ label, iso }) {
  const d = diasHastaISO(iso)
  let color = 'var(--app-text-soft)', nota = ''
  if (d != null) {
    if (d < 0) { color = '#ef4444'; nota = `venció hace ${-d} d` }
    else if (d <= 30) { color = '#f59e0b'; nota = `vence en ${d} d` }
    else { color = '#22c55e'; nota = 'vigente' }
  }
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2" style={{ background: 'var(--app-bg)' }}>
      <span className="text-sm" style={{ color: 'var(--app-text-soft)' }}>{label}</span>
      <span className="text-right text-xs font-bold" style={{ color }}>{fmtDMY(iso)}{nota ? ` · ${nota}` : ''}</span>
    </div>
  )
}

// Vehículos del propietario — SOLO LECTURA (datos + estado de documentos + conductores).
function VehiculosAppRO({ vehiculos, primary, onBack }) {
  const [abierto, setAbierto] = useState(null)
  return (
    <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
        <button onClick={onBack} className="text-sm font-semibold">← Volver</button>
        <span className="font-display text-base font-extrabold">🚐 Vehículos</span>
      </header>
      <div className="mx-auto max-w-xl px-4 py-5">
        <p className="mb-3 text-xs" style={{ color: 'var(--app-text-soft)' }}>Tus vehículos (solo lectura). Toca uno para ver sus documentos.</p>
        {vehiculos.length === 0 ? (
          <p className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No tienes vehículos asignados.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {vehiculos.map((v) => (
              <div key={v.id} className="rounded-xl border" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                <button onClick={() => setAbierto(abierto === v.id ? null : v.id)} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left">
                  <span className="min-w-0">
                    <span className="block font-display text-base font-extrabold">{v.placa || '—'}</span>
                    <span className="block truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>{[v.marca, v.linea].filter(Boolean).join(' ') || '—'}{v.modelo ? ` · ${v.modelo}` : ''} · Móvil {v.numero_interno || '—'}</span>
                  </span>
                  <span style={{ color: 'var(--app-text-soft)' }}>{abierto === v.id ? '▲' : '▼'}</span>
                </button>
                {abierto === v.id && (
                  <div className="flex flex-col gap-1.5 border-t px-4 py-3" style={{ borderColor: 'var(--app-line)' }}>
                    <div className="grid grid-cols-2 gap-1.5 text-xs" style={{ color: 'var(--app-text-soft)' }}>
                      <span>Clase: <b style={{ color: 'var(--app-text)' }}>{v.clase || '—'}</b></span>
                      <span>Cilindraje: <b style={{ color: 'var(--app-text)' }}>{v.cilindraje || '—'}</b></span>
                      <span>Servicio: <b style={{ color: 'var(--app-text)' }}>{v.vehiculo_servicio || '—'}</b></span>
                      <span>Tarjeta op.: <b style={{ color: 'var(--app-text)' }}>{v.tarjeta_operacion || '—'}</b></span>
                    </div>
                    <p className="mt-1 text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--app-text-soft)' }}>Documentos</p>
                    <DocEstado label="SOAT" iso={v.fecha_venc_soat} />
                    <DocEstado label="Tecnomecánica" iso={v.fecha_venc_tecnomecanica} />
                    <DocEstado label="Tarjeta de operación" iso={v.fecha_venc_toperacion} />
                    <DocEstado label="RCC / RCE" iso={v.fecha_venc_rcc_rce} />
                    <DocEstado label="Rev. preventiva" iso={v.fecha_venc_preventiva} />
                    {Array.isArray(v.conductores_asignados) && v.conductores_asignados.length > 0 && (
                      <>
                        <p className="mt-1 text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--app-text-soft)' }}>Conductores</p>
                        {v.conductores_asignados.map((c, i) => (
                          <p key={i} className="text-sm" style={{ color: 'var(--app-text)' }}>{c.nombre}{c.documento ? ` · ${c.documento}` : ''}</p>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// Conductores asignados a los vehículos del propietario. El propietario puede SUBIR
// sus documentos (hoja de vida, cédula, licencia, seguridad social); quedan pendientes.
function ConductoresAppRO({ conductores, cargando, primary, onBack, empresa, usuario }) {
  const [docCond, setDocCond] = useState(null)
  return (
    <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
        <button onClick={onBack} className="text-sm font-semibold">← Volver</button>
        <span className="font-display text-base font-extrabold">🧑‍✈️ Conductores</span>
      </header>
      <div className="mx-auto max-w-xl px-4 py-5">
        <p className="mb-3 text-xs" style={{ color: 'var(--app-text-soft)' }}>Conductores asignados a tus vehículos. Puedes subir sus documentos (quedan pendientes de aprobación).</p>
        {cargando ? (
          <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Cargando…</p>
        ) : conductores.length === 0 ? (
          <p className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No hay conductores asignados a tus vehículos.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {conductores.map((c) => (
              <div key={c.id} className="rounded-xl border px-4 py-3" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                <p className="font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>{nombreConductor(c)}</p>
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>CC {c.documento || '—'}{c.celular ? ` · 📱 ${c.celular}` : ''}</p>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--app-text-soft)' }}>
                  Licencia {c.licencia_numero || '—'}{c.categoria_licencia ? ` · Cat. ${c.categoria_licencia}` : ''}{c.licencia_vencimiento ? ` · vence ${fmtDMY(c.licencia_vencimiento)}` : ''}
                </p>
                {c.estado_habilitacion === 'inactivo' && <span className="mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold" style={{ background: '#ef444422', color: '#ef4444' }}>Inactivo</span>}
                <button onClick={() => setDocCond(c)} className="mt-2 rounded-lg px-3 py-1.5 text-xs font-bold text-white" style={{ background: primary }}>📄 Documentos</button>
              </div>
            ))}
          </div>
        )}
      </div>
      {docCond && (
        <DocumentosEntidad
          empresa={empresa} entidad="conductor" entidadId={docCond.id}
          titulo={nombreConductor(docCond)} nombreRef={nombreConductor(docCond)}
          puedeSubir puedeAprobar={false} esAdmin={false}
          revisor={usuario || 'Propietario'} subidoRol="propietario" onClose={() => setDocCond(null)}
        />
      )}
    </div>
  )
}

// Reportes (vencimientos) dentro de la app. Usa la página de la plataforma, que ya
// filtra por rol (propietario: sus vehículos; conductor: el que maneja).
function ReportesAppRO({ primary, onBack }) {
  return (
    <div className="min-h-screen bg-cloud">
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
        <button onClick={onBack} className="text-sm font-semibold">← Volver</button>
        <span className="font-display text-base font-extrabold">📊 Reportes</span>
      </header>
      <div className="mx-auto max-w-4xl px-4 py-4">
        <Suspense fallback={<p className="text-ink-faint">Cargando reportes…</p>}>
          <Reportes />
        </Suspense>
      </div>
    </div>
  )
}

// Cobros dentro de la app (reutiliza la página de la plataforma, en fondo claro).
function CobrosApp({ primary, onBack }) {
  return (
    <div className="min-h-screen bg-cloud">
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
        <button onClick={onBack} className="text-sm font-semibold">← Volver</button>
        <span className="font-display text-base font-extrabold">💵 Cobros</span>
      </header>
      <div className="mx-auto max-w-4xl px-4 py-4">
        <Suspense fallback={<p className="text-ink-faint">Cargando cobros…</p>}>
          <Cobros />
        </Suspense>
      </div>
    </div>
  )
}

// ---------- APP DE FUEC (propietarios / admin / operativo) ----------
function HomeFuec({ empresa, user, propietarioId, esPropietario, conductorId, onLogout, conMantenimiento, empresas, empresaActivaId, onCambiarEmpresa }) {
  const { actualizarPassword, nombreUsuario } = useAuth()
  // Un propietario que ADEMÁS es conductor (tiene ficha de conductor vinculada) puede
  // hacer tareas de conductor: Preoperacional y Rutas. El propietario "normal" no las ve.
  const tambienConductor = !!conductorId
  const [pantalla, setPantalla] = useState('home') // home | completo | form | ver | rapidoPick
  const [dupId, setDupId] = useState(null)
  const [verId, setVerId] = useState(null)
  const [vehiculos, setVehiculos] = useState([])
  const [fuecs, setFuecs] = useState([])
  const [cargando, setCargando] = useState(true)
  const [cargandoFuec, setCargandoFuec] = useState(false)
  const [fuecCargado, setFuecCargado] = useState(false)
  const fFuec = usePeriodo('mes')   // por defecto muestra el mes actual, no todos
  const [modal, setModal] = useState('')
  const [condProp, setCondProp] = useState(null)   // propietario como "conductor" para la preoperacional
  const [vehSel, setVehSel] = useState(null)       // vehículo elegido para preoperacional
  const primary = empresa?.color_primario || '#16a34a'
  // Permisos por rol (configurados en la plataforma): se respetan también en la app/APK.
  // Si la persona es propietario Y conductor, se UNEN los permisos de ambos roles.
  const rolesVer = tambienConductor ? ['propietario', 'conductor'] : ['propietario']
  const ver = (to) => moduloHabilitadoUnion(empresa, rolesVer, to)

  async function cargar() {
    setCargando(true)
    // Vehículos y propietario en paralelo (los FUEC se cargan aparte, al entrar a esa pantalla).
    const [vsAll, pr] = await Promise.all([
      listVehiculos({ empresaId: empresa.id }).catch(() => []),
      propietarioId ? getPropietario(propietarioId).catch(() => null) : Promise.resolve(null),
    ])
    let vs = vsAll
    // Un propietario ve SOLO sus vehículos; si no está vinculado a su ficha, no ve ninguno.
    if (esPropietario) vs = propietarioId ? vs.filter((v) => propietarioTieneVehiculo(v, propietarioId)) : []
    setVehiculos(vs)
    if (pr) setCondProp({ id: pr.id, nombres: pr.nombres || pr.compania || nombreUsuario || 'Responsable', apellidos: pr.apellidos || '', documento: pr.documento || '' })
    else if (!propietarioId) setCondProp({ id: null, nombres: nombreUsuario || 'Responsable', apellidos: '', documento: '' })
    setCargando(false)
  }
  useEffect(() => { cargar() }, [empresa?.id])

  // Carga los FUEC del propietario solo cuando entra a la pantalla de FUEC (no pesa en el arranque).
  async function cargarFuecs(vs = vehiculos) {
    setCargandoFuec(true)
    const fsAll = await listFuec({ empresaId: empresa.id }).catch(() => [])
    let fs = fsAll
    if (esPropietario && propietarioId) {
      const mias = new Set(vs.map((v) => String(v.id)))
      fs = fs.filter((f) => mias.has(String(f.vehiculo_id)))
    }
    setFuecs(fs)
    setFuecCargado(true)
    setCargandoFuec(false)
  }
  function abrirFuec() { setPantalla('fuec'); cargarFuecs() }

  // Conductores del propietario (solo lectura): los asignados a sus vehículos.
  const [condsRO, setCondsRO] = useState([])
  const [cargandoConds, setCargandoConds] = useState(false)
  async function cargarConductores(vs = vehiculos) {
    setCargandoConds(true)
    const ids = new Set()
    vs.forEach((v) => (v.conductores_asignados || []).forEach((a) => ids.add(String(a.id))))
    if (ids.size === 0) { setCondsRO([]); setCargandoConds(false); return }
    const todos = await listConductores({ empresaId: empresa.id }).catch(() => [])
    setCondsRO(todos.filter((c) => ids.has(String(c.id))))
    setCargandoConds(false)
  }
  function abrirConductores() { setPantalla('conductores'); cargarConductores() }

  function volverHome() { setPantalla('home'); setDupId(null); setVerId(null); setVehSel(null); cargar() }
  function verGenerado(id) { setVerId(id); setPantalla('ver') }
  function repetir(id) { setDupId(id); setPantalla('form') }
  function elegirVehiculoRapido(veh) {
    const ultimo = fuecs.find((f) => String(f.vehiculo_id) === String(veh.id))
    if (!ultimo) { alert(`${veh.placa} no tiene un FUEC previo para copiar. Usa "FUEC completo" la primera vez.`); return }
    setDupId(ultimo.id); setPantalla('form')
  }

  // Formulario FUEC (reutiliza el de la plataforma; tema claro para leer bien).
  if (pantalla === 'completo' || pantalla === 'form') {
    return (
      <div className="min-h-screen bg-cloud">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <Suspense fallback={<p className="text-ink-faint">Cargando FUEC…</p>}>
            <FuecForm duplicar={pantalla === 'form'} idProp={pantalla === 'form' ? dupId : null}
              onDone={(id) => verGenerado(id)} onCancel={volverHome} />
          </Suspense>
        </div>
      </div>
    )
  }
  if (pantalla === 'ver') {
    return (
      <div className="min-h-screen bg-cloud">
        <div className="mx-auto max-w-4xl px-4 py-4">
          <Suspense fallback={<p className="text-ink-faint">Cargando…</p>}>
            <FuecImprimir idProp={verId} onBack={volverHome} />
          </Suspense>
        </div>
      </div>
    )
  }

  // Selector de vehículo para "FUEC rápido".
  if (pantalla === 'rapidoPick') {
    return (
      <div className="min-h-screen bg-cloud">
        <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
          <button onClick={() => setPantalla('home')} className="text-sm font-semibold">← Volver</button>
          <span className="font-display text-base font-extrabold">⚡ FUEC rápido</span>
        </header>
        <div className="mx-auto max-w-xl px-4 py-5">
          <p className="mb-3 text-sm text-ink-soft">Elige el vehículo. Se copiará su <b>último FUEC</b> y solo cambias las fechas (y conductor si quieres).</p>
          <div className="flex flex-col gap-2">
            {vehiculos.map((v) => {
              const tiene = fuecs.some((f) => String(f.vehiculo_id) === String(v.id))
              return (
                <button key={v.id} onClick={() => elegirVehiculoRapido(v)}
                  className="flex items-center justify-between rounded-xl border-2 border-cloud-line bg-white px-4 py-3 text-left">
                  <span>
                    <span className="block font-display text-base font-extrabold text-ink">{v.placa}</span>
                    <span className="block text-xs text-ink-soft">{v.marca} {v.modelo} · Móvil {v.numero_interno || '—'}</span>
                  </span>
                  <span className={`text-xs font-bold ${tiene ? 'text-brand-600' : 'text-ink-faint'}`}>{tiene ? 'Copiar último →' : 'Sin FUEC previo'}</span>
                </button>
              )
            })}
            {vehiculos.length === 0 && <p className="rounded-xl bg-coral-400/15 px-4 py-3 text-sm text-coral-500">No tienes vehículos asignados.</p>}
          </div>
        </div>
      </div>
    )
  }

  // Preoperacional (propietario): elegir vehículo.
  if (pantalla === 'preopPick') {
    return (
      <div className="min-h-screen bg-cloud">
        <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
          <button onClick={() => setPantalla('home')} className="text-sm font-semibold">← Volver</button>
          <span className="font-display text-base font-extrabold">📋 Preoperacional</span>
        </header>
        <div className="mx-auto max-w-xl px-4 py-5">
          <p className="mb-3 text-sm text-ink-soft">Elige el vehículo para hacer la revisión preoperacional.</p>
          <div className="flex flex-col gap-2">
            {vehiculos.map((v) => (
              <button key={v.id} onClick={() => { setVehSel(v); setPantalla('preopCaptura') }}
                className="rounded-xl border-2 border-cloud-line bg-white px-4 py-3 text-left">
                <span className="block font-display text-base font-extrabold text-ink">{v.placa}</span>
                <span className="block text-xs text-ink-soft">{v.marca} {v.modelo} · Móvil {v.numero_interno || '—'}</span>
              </button>
            ))}
            {vehiculos.length === 0 && <p className="rounded-xl bg-white px-4 py-3 text-sm text-coral-500">No tienes vehículos asignados.</p>}
          </div>
        </div>
        {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
      </div>
    )
  }
  if (pantalla === 'preopCaptura' && vehSel) {
    return <PreoperacionalCaptura empresa={empresa} vehiculo={vehSel} conductor={condProp}
      onCancel={() => setPantalla('preopPick')} onDone={() => volverHome()} />
  }
  if (pantalla === 'rutas') {
    return <RegistroRutas empresa={empresa} vehiculos={vehiculos} primary={primary} onBack={() => setPantalla('home')} />
  }
  if (pantalla === 'documentos') {
    return <DocumentosApp empresa={empresa} vehiculos={vehiculos} usuario={nombreUsuario || 'Propietario'} rol="propietario" primary={primary} onBack={() => setPantalla('home')} />
  }
  if (pantalla === 'mantenimiento') {
    return <PanelMantenimiento empresa={empresa} onBack={() => setPantalla('home')}
      soloRegistrar={!conMantenimiento} vehiculoIds={conMantenimiento ? null : vehiculos.map((v) => v.id)} />
  }
  if (pantalla === 'vehiculos') {
    return <VehiculosAppRO vehiculos={vehiculos} primary={primary} onBack={() => setPantalla('home')} />
  }
  if (pantalla === 'conductores') {
    return <ConductoresAppRO conductores={condsRO} cargando={cargandoConds} primary={primary} empresa={empresa} usuario={nombreUsuario} onBack={() => setPantalla('home')} />
  }
  if (pantalla === 'cobros') {
    return <CobrosApp primary={primary} onBack={() => setPantalla('home')} />
  }
  if (pantalla === 'reportes') {
    return <ReportesAppRO primary={primary} onBack={() => setPantalla('home')} />
  }

  // Sección FUEC: generar uno nuevo y ver/repetir los anteriores.
  if (pantalla === 'fuec') {
    return (
      <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
        <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
          <button onClick={() => setPantalla('home')} className="text-sm font-semibold">← Volver</button>
          <span className="font-display text-base font-extrabold">📄 FUEC</span>
        </header>
        <div className="mx-auto max-w-xl px-4 py-5">
          <button onClick={() => { setDupId(null); setPantalla('completo') }}
            className="w-full rounded-2xl px-5 py-4 text-left text-white shadow-glow" style={{ background: primary }}>
            <span className="block font-display text-lg font-extrabold">➕ Generar FUEC</span>
            <span className="block text-sm text-white/85">Llena el formulario y genera el documento</span>
          </button>

          <div className="mt-6">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--app-text-soft)' }}>Tus FUEC</p>
            <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>Busca por día, semana, mes o una fecha (según el inicio de vigencia).</p>
            <FiltroFecha f={fFuec} primary={primary} />
            {(() => {
              const vista = fuecs.filter((f) => fFuec.pasa(f.vigencia_inicio || f.created_at))
              return (cargandoFuec || (!fuecCargado && cargando)) ? (
              <p className="mt-3 text-sm" style={{ color: '#5f7d6e' }}>Cargando…</p>
            ) : fuecs.length === 0 ? (
              <p className="mt-3 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>Aún no hay FUEC. Genera el primero con el botón de arriba.</p>
            ) : vista.length === 0 ? (
              <p className="mt-3 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No hay FUEC en ese periodo. Cambia el filtro o elige “Todas”.</p>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {vista.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold" style={{ color: 'var(--app-text)' }}>{f.placa || '—'} · FUEC {f.contrato_hijo || f.numero_fuec || ''}</p>
                      <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>Vigencia: {f.vigencia_inicio || '—'} a {f.vigencia_fin || '—'}</p>
                    </div>
                    <div className="flex flex-none gap-1.5">
                      <button onClick={() => repetir(f.id)} className="rounded-lg px-2.5 py-1.5 text-xs font-bold" style={{ background: primary, color: 'var(--on-brand-500)' }}>Repetir</button>
                      <button onClick={() => verGenerado(f.id)} className="rounded-lg px-2.5 py-1.5 text-xs font-bold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text-soft)' }}>Ver</button>
                    </div>
                  </div>
                ))}
              </div>
            )
            })()}
          </div>
        </div>
        {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
      </div>
    )
  }

  // HOME de la app de FUEC (mismo diseño oscuro que el conductor).
  return (
    <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <header className="flex items-center gap-3 px-4 pb-6 pt-3 text-white"
        style={{ background: `linear-gradient(135deg, ${primary} 0%, ${primary} 45%, rgb(var(--brand-600)) 100%)`, borderRadius: '0 0 24px 24px', boxShadow: '0 10px 30px -14px rgb(var(--brand-600))' }}>
        {empresa?.logo_url
          ? <img src={empresa.logo_url} alt="" className="h-9 w-auto max-w-[120px] rounded-lg bg-white/90 object-contain p-0.5 drop-shadow" />
          : <span className="font-display text-lg font-extrabold">{empresa?.nombre}</span>}
        <button onClick={() => setModal('pass')} className="ml-auto rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur" title="Cambiar contraseña">🔑</button>
        <SelectorEmpresaApp empresas={empresas} empresaActivaId={empresaActivaId} onCambiarEmpresa={onCambiarEmpresa} />
        <BotonVolverRol />
        <button onClick={onLogout} className="rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur">Salir</button>
      </header>

      <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
        <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Hola,</p>
        <h1 className="font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)', wordBreak: 'break-word' }}>
          {nombreUsuario || (condProp && `${condProp.nombres || ''} ${condProp.apellidos || ''}`.trim()) || 'Propietario'}
        </h1>

        <BannerAvisos empresaId={empresa?.id} rol="propietario" className="mt-4" />

        {/* Secciones. Se respetan los permisos por rol configurados en la plataforma.
            Preoperacional y Rutas solo si el propietario también es conductor. */}
        <div className="mt-5 flex flex-col gap-3">
          {tambienConductor && ver('/preoperacionales') && (
            <button onClick={() => setPantalla('preopPick')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">📋</span>
              <span><span className="block font-display text-lg font-extrabold">Preoperacional</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Revisar un vehículo</span></span>
            </button>
          )}
          {ver('/fuec') && (
            <button onClick={abrirFuec} className="flex items-center gap-4 rounded-2xl px-5 py-5 text-left text-white shadow-glow" style={{ background: primary }}>
              <span className="text-3xl">📄</span>
              <span><span className="block font-display text-lg font-extrabold">FUEC</span><span className="block text-sm text-white/85">Generar y ver tus FUEC</span></span>
            </button>
          )}
          {tambienConductor && ver('/rodamiento') && (
            <button onClick={() => setPantalla('rutas')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">🗓️</span>
              <span><span className="block font-display text-lg font-extrabold">Rutas</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Registro de recorridos</span></span>
            </button>
          )}
          {ver('/vehiculos') && (
            <button onClick={() => setPantalla('vehiculos')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">🚐</span>
              <span><span className="block font-display text-lg font-extrabold">Vehículos</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Tus vehículos y sus documentos</span></span>
            </button>
          )}
          {ver('/conductores') && (
            <button onClick={abrirConductores} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">🧑‍✈️</span>
              <span><span className="block font-display text-lg font-extrabold">Conductores</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Los asignados a tus vehículos</span></span>
            </button>
          )}
          {ver('/cobros') && (
            <button onClick={() => setPantalla('cobros')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">💵</span>
              <span><span className="block font-display text-lg font-extrabold">Cobros</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Tu administración y pagos</span></span>
            </button>
          )}
          {ver('/reportes') && (
            <button onClick={() => setPantalla('reportes')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">📊</span>
              <span><span className="block font-display text-lg font-extrabold">Reportes</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Vencimientos de tus vehículos</span></span>
            </button>
          )}
          {ver('/vehiculos') && (
            <button onClick={() => setPantalla('documentos')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">📄</span>
              <span><span className="block font-display text-lg font-extrabold">Documentos</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Sube SOAT, tecnomecánica, pólizas…</span></span>
            </button>
          )}
          {ver('/mantenimiento') && (
            <button onClick={() => setPantalla('mantenimiento')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
              <span className="text-3xl">🔧</span>
              <span><span className="block font-display text-lg font-extrabold">Mantenimiento</span><span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>{conMantenimiento ? 'Preoperacional y ficha de mantenimientos' : 'Registra y consulta los mantenimientos de tus vehículos'}</span></span>
            </button>
          )}
        </div>
        <div className="mt-4"><SelectorTema /></div>
      </div>

      {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
    </div>
  )
}

// De una preoperacional con novedad, saca los ítems marcados Regular/Malo con su observación.
function itemsNovedad(r) {
  const out = []
  const resp = r?.respuestas || {}
  const obs = r?.observaciones || {}
  const preg = Array.isArray(r?.preguntas) ? r.preguntas : []
  const tituloDe = (k) => (preg.find((p) => p.key === k)?.titulo) || k
  for (const k of Object.keys(resp)) {
    const v = resp[k]
    if (v === 'R' || v === 'M') out.push({ titulo: tituloDe(k), nivel: v, obs: (obs[k] || '').trim() })
  }
  return out
}

// Filtro de fecha reutilizable (Todas / Día / Semana / Mes / Año) para las listas de la app.
function usePeriodo(inicial = 'todas') {
  const valInit = (p) => {
    const h = fechaLocalISO()
    return (p === 'dia' || p === 'semana') ? h : p === 'mes' ? h.slice(0, 7) : p === 'anio' ? h.slice(0, 4) : ''
  }
  const [periodo, setPeriodoRaw] = useState(inicial)
  const [valor, setValor] = useState(valInit(inicial))
  const setPeriodo = (p) => { setPeriodoRaw(p); setValor(valInit(p)) }
  const pasa = (fecha) => periodo === 'todas' || (valor ? dentroPeriodo(fecha, periodo, valor) : true)
  return { periodo, valor, setPeriodo, setValor, pasa }
}

function FiltroFecha({ f, primary }) {
  const estiloInput = { background: 'var(--app-bg)', borderColor: 'var(--app-line)', color: 'var(--app-text)' }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <select value={f.periodo} onChange={(e) => f.setPeriodo(e.target.value)}
        className="rounded-lg border px-2.5 py-1.5 text-xs font-bold" style={estiloInput}>
        <option value="todas">📅 Todas</option>
        <option value="dia">Día</option>
        <option value="semana">Semana</option>
        <option value="mes">Mes</option>
        <option value="anio">Año</option>
      </select>
      {f.periodo === 'dia' && <input type="date" value={f.valor} onChange={(e) => f.setValor(e.target.value)} className="rounded-lg border px-2.5 py-1.5 text-xs" style={estiloInput} />}
      {f.periodo === 'semana' && <input type="date" value={f.valor} onChange={(e) => f.setValor(e.target.value)} className="rounded-lg border px-2.5 py-1.5 text-xs" style={estiloInput} title="Elige cualquier día de la semana" />}
      {f.periodo === 'mes' && <input type="month" value={f.valor} onChange={(e) => f.setValor(e.target.value)} className="rounded-lg border px-2.5 py-1.5 text-xs" style={estiloInput} />}
      {f.periodo === 'anio' && <input type="number" value={f.valor} onChange={(e) => f.setValor(e.target.value)} placeholder="2026" className="w-24 rounded-lg border px-2.5 py-1.5 text-xs" style={estiloInput} />}
      {f.periodo === 'semana' && <span className="text-[11px]" style={{ color: 'var(--app-text-soft)' }}>(lun–dom)</span>}
      {f.periodo !== 'todas' && <button onClick={() => f.setPeriodo('todas')} className="rounded-lg px-2.5 py-1.5 text-xs font-bold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text-soft)' }}>✕ Limpiar</button>}
    </div>
  )
}

// Panel de MANTENIMIENTO (todas las empresas). El técnico atiende TODA la empresa:
//   1) Preoperacional: hacer la revisión de un vehículo y ver las novedades de todos.
//   2) Ficha de mantenimientos: registrar y ver todos los mantenimientos programados.
// Se usa como app completa (solo mecánico) o embebido en la app del propietario/conductor
// cuando el mecánico también tiene esa ficha. Si viene `onBack`, muestra "← Volver".
// soloRegistrar: modo para PROPIETARIO/CONDUCTOR. Solo pueden SUBIR mantenimientos y ver los
//   de SUS vehículos; no pueden asignar/agendar. vehiculoIds limita a sus vehículos.
function PanelMantenimiento({ empresa, onLogout, onBack, empresas, empresaActivaId, onCambiarEmpresa, soloRegistrar = false, vehiculoIds = null }) {
  const { actualizarPassword, nombreUsuario, user } = useAuth()
  const [avisoPush, setAvisoPush] = useState('')
  // Activa las notificaciones push (llegan al teléfono aunque esté fuera de la app).
  async function activarAvisos() {
    setAvisoPush('⏳ Activando avisos…')
    try {
      if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        setAvisoPush('⚠️ Este navegador no soporta notificaciones aquí. En iPhone: Compartir → Agregar a inicio y abre desde el ícono.')
        return
      }
      const r = await Promise.race([
        activarPushUsuario({ empresa, email: user?.email }),
        new Promise((res) => setTimeout(() => res({ ok: false, motivo: 'timeout' }), 20000)),
      ])
      if (r?.ok) setAvisoPush('✅ ¡Avisos activados! Te llegará una notificación cuando asignen un mantenimiento nuevo.')
      else if (r?.motivo === 'sin-permiso') setAvisoPush('⚠️ Permiso bloqueado. Actívalo en los Ajustes del teléfono (esta app → Notificaciones) y vuelve a intentar.')
      else if (r?.motivo === 'timeout') setAvisoPush('⚠️ Tardó demasiado. Si saliste del permiso, vuelve a tocar el botón.')
      else setAvisoPush('⚠️ No se pudo activar. Detalle: ' + (r?.motivo || 'desconocido'))
    } catch (e) { setAvisoPush('⚠️ Error: ' + (e?.message || 'desconocido')) }
  }
  const primary = empresa?.color_primario || '#16a34a'
  const hoy = fechaLocalISO()
  // En modo "solo registrar" entra directo a la ficha (sin el inicio con preoperacional).
  const [pantalla, setPantalla] = useState(soloRegistrar ? 'ficha' : 'home')   // home | preop | preopCaptura | ficha
  const [seccion, setSeccion] = useState('plan')      // (ficha) plan | ultimos
  const [preopTab, setPreopTab] = useState('hacer')   // (preop) hacer | realizadas | novedades
  const [vehSel, setVehSel] = useState(null)
  const [preopInicial, setPreopInicial] = useState('')   // '' (flujo normal) | 'taller' (acceso rápido)
  const [vehiculos, setVehiculos] = useState([])
  const [planes, setPlanes] = useState([])
  const [kmPorVeh, setKmPorVeh] = useState({})
  const [preops, setPreops] = useState([])
  const [cargando, setCargando] = useState(true)
  const [modalAsignar, setModalAsignar] = useState(null)     // base para ModalMant (asignar/programar)
  const [modalResultado, setModalResultado] = useState(null) // accion para ModalResultado (registrar hecho)
  const [modal, setModal] = useState('')
  const [vencNotas, setVencNotas] = useState({})             // notas de vencimientos (actualizó/aplazó)
  const [notaModal, setNotaModal] = useState(null)           // { r, estado } al marcar un vencimiento
  const fRealiz = usePeriodo()   // filtro de fecha: preoperacionales realizadas
  const fNov = usePeriodo()      // filtro de fecha: novedades
  const fMant = usePeriodo()     // filtro de fecha: mantenimientos

  // El usuario de mantenimiento firma la preoperacional como revisor (no necesita ficha de conductor).
  const revisor = { id: null, nombres: nombreUsuario || 'Mantenimiento', apellidos: '', documento: '' }

  async function cargar() {
    setCargando(true)
    // Todas las consultas en paralelo (más rápido que una tras otra).
    const [vsAll, planesAll, preopsAll, notas] = await Promise.all([
      listVehiculos({ empresaId: empresa.id }).catch(() => []),
      listMantPlan({ empresaId: empresa.id }).catch(() => []),
      listPreoperacionales({ empresaId: empresa.id }).catch(() => []),
      getMantVencNotas(empresa.id).catch(() => ({})),
    ])
    // En modo "solo registrar", el propietario/conductor solo ve SUS vehículos (y sus mantenimientos).
    const permit = vehiculoIds ? new Set(vehiculoIds.map(String)) : null
    const vs = permit ? vsAll.filter((v) => permit.has(String(v.id))) : vsAll
    const planes = permit ? planesAll.filter((p) => permit.has(String(p.vehiculo_id))) : planesAll
    const preops = permit ? preopsAll.filter((p) => permit.has(String(p.vehiculo_id))) : preopsAll
    setVehiculos(vs)
    setPlanes(planes)
    setVencNotas(notas || {})
    const km = {}
    for (const r of preops) {
      if (!r.kilometraje) continue
      const k = String(r.vehiculo_id)
      const fh = (r.fecha || '') + (r.hora || '')
      if (!km[k] || fh > km[k].fh) km[k] = { km: r.kilometraje, fh }
    }
    setKmPorVeh(Object.fromEntries(Object.entries(km).map(([k, v]) => [k, v.km])))
    setPreops(preops)
    setCargando(false)
  }
  useEffect(() => { cargar() }, [empresa?.id])

  // Colores sólidos (fondo + texto fijos) para que se lean en modo claro y oscuro.
  const EST = {
    vencido: { label: '🔴 Vencido', bg: '#dc2626', color: '#ffffff' },
    proximo: { label: '🟠 Próximo', bg: '#f59e0b', color: '#3a2600' },
    ok: { label: '🟢 Al día', bg: '#16a34a', color: '#ffffff' },
  }

  // TODOS los planes de la empresa, con su estado y ordenados por urgencia (el técnico ve todo).
  const planesOrden = useMemo(() => {
    const peso = { vencido: 0, proximo: 1, ok: 2 }
    return planes.map((p) => {
      const km = kmPorVeh[String(p.vehiculo_id)] || ''
      const est = estadoMantenimiento(p, km)
      const veh = vehiculos.find((v) => String(v.id) === String(p.vehiculo_id))
      return { plan: p, veh, est, km }
    }).sort((a, b) => (peso[a.est] - peso[b.est]) || String(a.veh?.placa || a.plan.placa || '').localeCompare(String(b.veh?.placa || b.plan.placa || '')))
  }, [planes, kmPorVeh, vehiculos])
  const pendientes = useMemo(() => planesOrden.filter((x) => x.est !== 'ok'), [planesOrden])
  // La fecha que manda para filtrar un mantenimiento: la de ejecución si ya se hizo, si no la programada.
  const fechaDePlan = (p) => p.fecha_ejecucion || p.fecha_programada || ''
  const planesFiltrados = useMemo(() => planesOrden.filter((x) => fMant.pasa(fechaDePlan(x.plan))), [planesOrden, fMant.periodo, fMant.valor])
  // Mantenimientos ya realizados (desde el plan: resultado = realizado), más recientes primero.
  const realizados = useMemo(() => planes
    .filter((p) => p.resultado === 'realizado')
    .map((p) => ({ ...p, _veh: vehiculos.find((v) => String(v.id) === String(p.vehiculo_id)) }))
    .filter((p) => fMant.pasa(fechaDePlan(p)))
    .sort((a, b) => String(fechaDePlan(b)).localeCompare(String(fechaDePlan(a)))), [planes, vehiculos, fMant.periodo, fMant.valor])

  // Vencimientos de documentos de los vehículos como mantenimientos "por hacer" (automáticos).
  const virtuales = useMemo(() => derivarVencimientos(vehiculos, planes, vencNotas), [vehiculos, planes, vencNotas])
  // Guarda la nota del vencimiento (se actualizó / se aplazó) con su motivo, compartida para todos.
  async function guardarNotaVenc(r, estado, motivo) {
    const campo = r.origen_venc
    const res = await saveMantVencNota({ empresaId: empresa?.id, vehiculoId: r.vehiculo_id, campo, estado, motivo, por: nombreUsuario || 'Mantenimiento', fechaDoc: r.fecha_programada }).catch(() => null)
    if (res?.notas) setVencNotas(res.notas)
    setNotaModal(null)
  }
  const vencFiltrados = useMemo(() => virtuales.filter((r) => fMant.pasa(r.fecha_programada)), [virtuales, fMant.periodo, fMant.valor])
  // Ocultar los vencimientos SOLO por el día de hoy: se guarda la fecha; mañana vuelven solos.
  const VENC_HIDE_KEY = `movtek_mant_venc_oculto_${empresa?.id}`
  const [vencOculto, setVencOculto] = useState(() => { try { return localStorage.getItem(VENC_HIDE_KEY) === hoy } catch { return false } })
  function toggleVenc() {
    setVencOculto((o) => {
      const nv = !o
      try { nv ? localStorage.setItem(VENC_HIDE_KEY, hoy) : localStorage.removeItem(VENC_HIDE_KEY) } catch {}
      return nv
    })
  }
  // Colores (tema app) para la etiqueta del vencimiento según cuántos días falten.
  // Se usan colores SÓLIDOS (fondo + texto fijos) para que se lean bien en modo claro y oscuro.
  const vencEstiloApp = (dias) => {
    if (dias == null) return { bg: '#f59e0b', color: '#3a2600', txt: 'Por hacer' }
    if (dias < 0) return { bg: '#dc2626', color: '#ffffff', txt: `Vencido hace ${Math.abs(dias)} día${Math.abs(dias) === 1 ? '' : 's'}` }
    if (dias === 0) return { bg: '#dc2626', color: '#ffffff', txt: 'Vence hoy' }
    if (dias <= 15) return { bg: '#f59e0b', color: '#3a2600', txt: `Faltan ${dias} día${dias === 1 ? '' : 's'}` }
    return { bg: '#0f766e', color: '#ffffff', txt: `Faltan ${dias} días` }
  }

  const preopsHoy = useMemo(() => preops.filter((r) => (r.fecha || '') === hoy), [preops, hoy])
  // Preoperacionales realizadas (toda la empresa), filtradas por fecha.
  const preopsRealizadas = useMemo(() => preops.filter((r) => fRealiz.pasa(r.fecha)), [preops, fRealiz.periodo, fRealiz.valor])
  // Novedades de TODA la empresa (qué salió en las preoperacionales), filtradas por fecha.
  const novedades = useMemo(() => preops.filter((r) => r.estado_general === 'novedad' && fNov.pasa(r.fecha)), [preops, fNov.periodo, fNov.valor])
  const vehConPreop = useMemo(() => new Set(preopsHoy.map((r) => String(r.vehiculo_id))), [preopsHoy])
  const sinPreop = useMemo(() => vehiculos.filter((v) => !vehConPreop.has(String(v.id))), [vehiculos, vehConPreop])

  const onSavedModal = () => { setModalAsignar(null); setModalResultado(null); cargar() }

  const nombreTipoPreop = (t) => t === TIPO.TALLER ? '🔧 En taller' : t === TIPO.DESCANSO ? '🛌 En descanso' : '📋 Preoperacional'
  const fFecha = (iso) => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es', { day: '2-digit', month: 'short' }) : '—'

  const Header = ({ atras }) => (
    <header className="flex items-center gap-3 px-4 pb-6 pt-3 text-white"
      style={{ background: `linear-gradient(135deg, ${primary} 0%, ${primary} 45%, rgb(var(--brand-600)) 100%)`, borderRadius: '0 0 24px 24px', boxShadow: '0 10px 30px -14px rgb(var(--brand-600))' }}>
      {atras
        ? <button onClick={atras} className="rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur">← Volver</button>
        : onBack
          ? <button onClick={onBack} className="rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur">← Volver</button>
          : empresa?.logo_url
            ? <img src={empresa.logo_url} alt="" className="h-9 w-auto max-w-[120px] rounded-lg bg-white/90 object-contain p-0.5 drop-shadow" />
            : <span className="font-display text-lg font-extrabold">{empresa?.nombre}</span>}
      <button onClick={() => setModal('pass')} className="ml-auto rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur" title="Cambiar contraseña">🔑</button>
      <SelectorEmpresaApp empresas={empresas} empresaActivaId={empresaActivaId} onCambiarEmpresa={onCambiarEmpresa} />
      <BotonVolverRol />
      {onLogout && <button onClick={onLogout} className="rounded-lg bg-white/25 px-3 py-1.5 text-sm font-semibold backdrop-blur">Salir</button>}
    </header>
  )

  // --- Preoperacional: captura del vehículo elegido ---
  if (pantalla === 'preopCaptura' && vehSel) {
    return <PreoperacionalCaptura empresa={empresa} vehiculo={vehSel} conductor={revisor} estadoInicial={preopInicial}
      onCancel={() => { setPreopInicial(''); setPantalla('preop') }}
      onDone={() => { setPreopInicial(''); setPantalla('preop'); cargar() }} />
  }

  // --- Preoperacional: elegir vehículo + estado del día ---
  if (pantalla === 'preop') {
    return (
      <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
        <Header atras={() => setPantalla('home')} />
        <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
          <h1 className="font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>📋 Preoperacional</h1>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <button onClick={() => setPreopTab('hacer')} className="rounded-xl py-2.5 text-xs font-extrabold"
              style={preopTab === 'hacer' ? { background: primary, color: 'var(--on-brand-500)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
              ✍️ Hacer
            </button>
            <button onClick={() => setPreopTab('realizadas')} className="rounded-xl py-2.5 text-xs font-extrabold"
              style={preopTab === 'realizadas' ? { background: primary, color: 'var(--on-brand-500)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
              📋 Realizadas
            </button>
            <button onClick={() => setPreopTab('novedades')} className="rounded-xl py-2.5 text-xs font-extrabold"
              style={preopTab === 'novedades' ? { background: primary, color: 'var(--on-brand-500)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
              ⚠️ Novedades{novedades.length ? ` (${novedades.length})` : ''}
            </button>
          </div>

          {cargando ? (
            <p className="mt-5 text-sm" style={{ color: '#5f7d6e' }}>Cargando…</p>
          ) : preopTab === 'hacer' ? (
            <>
              <p className="mt-4 text-sm" style={{ color: 'var(--app-text-soft)' }}>Elige el vehículo para hacer la revisión.</p>
              <div className="mt-2 flex flex-col gap-2">
                {vehiculos.length === 0 ? (
                  <p className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No hay vehículos registrados.</p>
                ) : vehiculos.map((v) => {
                  const hecha = vehConPreop.has(String(v.id))
                  return (
                    <div key={v.id} className="flex items-center gap-2 rounded-xl border px-4 py-3" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                      <button onClick={() => { setPreopInicial(''); setVehSel(v); setPantalla('preopCaptura') }} className="min-w-0 flex-1 text-left">
                        <span className="block font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>{v.placa}</span>
                        <span className="block text-xs" style={{ color: 'var(--app-text-soft)' }}>{v.marca} {v.modelo} · Móvil {v.numero_interno || '—'}</span>
                      </button>
                      <span className="rounded-full px-2.5 py-1 text-[11px] font-extrabold" style={hecha ? { background: '#16a34a', color: '#ffffff' } : { background: '#f59e0b', color: '#3a2600' }}>
                        {hecha ? '✅ Hecha hoy' : '⏳ Pendiente'}
                      </span>
                      <button onClick={() => { setPreopInicial('taller'); setVehSel(v); setPantalla('preopCaptura') }} title="Marcar este vehículo EN TALLER"
                        className="flex-none rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>🔧 Taller</button>
                    </div>
                  )
                })}
              </div>

              {/* Quién hizo la del día */}
              {preopsHoy.length > 0 && (
                <div className="mt-6">
                  <p className="mb-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: '#16a34a' }}>✅ Ya hicieron la del día ({preopsHoy.length})</p>
                  <div className="flex flex-col gap-2">
                    {preopsHoy.map((r) => (
                      <div key={r.id} className="flex items-center gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold" style={{ color: 'var(--app-text)' }}>{r.placa || '—'} · {r.conductor_nombre || '—'}</p>
                          <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>{nombreTipoPreop(r.tipo)} · {r.hora || ''}{r.kilometraje ? ` · ${Number(r.kilometraje).toLocaleString()} km` : ''}</p>
                        </div>
                        {(!r.tipo || r.tipo === TIPO.PREOP) && r.estado_general === 'novedad' && (
                          <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: '#3a1510', color: '#ffb4a2' }}>⚠️ Novedad</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : preopTab === 'realizadas' ? (
            <>
              <p className="mt-4 text-sm" style={{ color: 'var(--app-text-soft)' }}>Preoperacionales realizadas en <b>toda la empresa</b>.</p>
              <FiltroFecha f={fRealiz} primary={primary} />
              <div className="mt-3 flex flex-col gap-2">
                {preopsRealizadas.length === 0 ? (
                  <p className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No hay preoperacionales en ese periodo.</p>
                ) : preopsRealizadas.map((r) => (
                  <div key={r.id} className="flex items-center gap-2 rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold" style={{ color: 'var(--app-text)' }}>{r.placa || '—'} · {r.conductor_nombre || '—'}</p>
                      <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>{nombreTipoPreop(r.tipo)} · {fFecha(r.fecha)}{r.hora ? ` ${r.hora}` : ''}{r.kilometraje ? ` · ${Number(r.kilometraje).toLocaleString()} km` : ''}</p>
                    </div>
                    {(!r.tipo || r.tipo === TIPO.PREOP) && r.estado_general === 'novedad' && (
                      <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: '#3a1510', color: '#ffb4a2' }}>⚠️ Novedad</span>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="mt-4 text-sm" style={{ color: 'var(--app-text-soft)' }}>Lo que salió en las preoperacionales de <b>toda la empresa</b>.</p>
              <FiltroFecha f={fNov} primary={primary} />
              <div className="mt-3 flex flex-col gap-2">
                {novedades.length === 0 ? (
                  <p className="rounded-xl px-4 py-3 text-sm font-semibold" style={{ background: '#d1fae5', color: '#065f46' }}>✅ Sin novedades en ese periodo.</p>
                ) : novedades.map((r) => {
                  const items = itemsNovedad(r)
                  return (
                    <div key={r.id} className="rounded-xl border px-3 py-3" style={{ borderColor: '#5a2a2a', background: 'var(--app-surface)' }}>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>{r.placa || '—'}</span>
                        <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>Móvil {r.numero_interno || '—'}</span>
                        <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: '#3a1510', color: '#ffb4a2' }}>⚠️ Novedad</span>
                      </div>
                      <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>{r.conductor_nombre || '—'} · {fFecha(r.fecha)}{r.hora ? ` ${r.hora}` : ''}{r.kilometraje ? ` · ${Number(r.kilometraje).toLocaleString()} km` : ''}</p>
                      {items.length > 0 ? (
                        <ul className="mt-2 flex flex-col gap-1">
                          {items.map((it, i) => (
                            <li key={i} className="rounded-lg px-2.5 py-1.5 text-xs" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>
                              <b style={{ color: it.nivel === 'M' ? '#dc2626' : '#b45309' }}>{it.nivel === 'M' ? '🔴 Malo' : '🟠 Regular'}:</b> {it.titulo}
                              {it.obs ? <span style={{ color: 'var(--app-text-soft)' }}> — {it.obs}</span> : ''}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>Reportó novedad (sin detalle por ítem).</p>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
        {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
      </div>
    )
  }

  // --- Ficha de mantenimientos: registrar + pendientes + últimos ---
  if (pantalla === 'ficha') {
    return (
      <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
        <Header atras={soloRegistrar ? onBack : () => setPantalla('home')} />
        <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
          <h1 className="font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)' }}>🔧 Ficha de mantenimientos</h1>
          {soloRegistrar && <p className="mt-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>Registra los mantenimientos de tus vehículos y consulta los que ya se hicieron.</p>}

          <div className={`mt-4 grid gap-2 ${soloRegistrar ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <button onClick={() => setModalResultado({ r: { fecha_programada: fechaLocalISO(), tipo: 'Preventivo' }, tipo: 'realizado', nuevo: true })}
              className="rounded-2xl px-4 py-4 text-left text-white shadow-glow" style={{ background: primary }}>
              <span className="block font-display text-base font-extrabold">✓ Registrar mantenimiento</span>
              <span className="block text-xs text-white/85">{soloRegistrar ? 'Sube uno que ya le hiciste al vehículo' : 'Algo imprevisto, ya hecho'}</span>
            </button>
            {/* "Agendar" (asignar a futuro) SOLO para el técnico de mantenimiento, no para propietario/conductor. */}
            {!soloRegistrar && (
              <button onClick={() => setModalAsignar({})}
                className="rounded-2xl border px-4 py-4 text-left" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
                <span className="block font-display text-base font-extrabold">➕ Agendar mantenimiento</span>
                <span className="block text-xs" style={{ color: 'var(--app-text-soft)' }}>Programa uno a futuro</span>
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={() => setSeccion('plan')} className="rounded-xl py-2.5 text-sm font-extrabold"
              style={seccion === 'plan' ? { background: primary, color: 'var(--on-brand-500)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
              🔧 Mantenimientos{pendientes.length ? ` (${pendientes.length} por hacer)` : ''}
            </button>
            <button onClick={() => setSeccion('ultimos')} className="rounded-xl py-2.5 text-sm font-extrabold"
              style={seccion === 'ultimos' ? { background: primary, color: 'var(--on-brand-500)' } : { background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
              🗂️ Realizados
            </button>
          </div>

          <FiltroFecha f={fMant} primary={primary} />

          {cargando ? (
            <p className="mt-5 text-sm" style={{ color: '#5f7d6e' }}>Cargando…</p>
          ) : seccion === 'plan' ? (
            <div className="mt-3 flex flex-col gap-2">
              {/* Vencimientos de documentos (automáticos). Se pueden ocultar solo por hoy. */}
              <label className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>
                <span>📄 Vencimientos de documentos{!vencOculto && vencFiltrados.length ? ` (${vencFiltrados.length})` : ''}</span>
                <span className="flex items-center gap-1.5" style={{ color: 'var(--app-text)' }}>
                  <input type="checkbox" checked={!vencOculto} onChange={toggleVenc} />
                  {vencOculto ? 'Ocultos hoy' : 'Mostrar'}
                </span>
              </label>
              {vencOculto && (
                <p className="rounded-xl px-3 py-2 text-[11px]" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text-soft)' }}>Los vencimientos están ocultos <b>solo por hoy</b>; mañana vuelven a aparecer automáticamente.</p>
              )}
              {!vencOculto && vencFiltrados.map((r) => {
                const e = vencEstiloApp(r.dias)
                return (
                  <div key={r.id} className="rounded-xl border px-3 py-3" style={{ borderColor: 'rgb(var(--brand-400))', background: 'var(--app-surface)' }}>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>{r.placa || '—'}</span>
                      <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>Móvil {r.numero_interno || '—'}</span>
                      <span className="ml-auto rounded-full px-2.5 py-1 text-xs font-extrabold" style={{ background: e.bg, color: e.color }}>{e.txt}</span>
                    </div>
                    <p className="mt-1 text-sm font-bold" style={{ color: 'var(--app-text-soft)' }}>📄 {r.descripcion}</p>
                    {r.nota && (
                      <div className="mt-2 rounded-lg px-3 py-2 text-xs" style={r.nota.estado === 'actualizado' ? { background: '#d1fae5', color: '#065f46' } : { background: '#fef3c7', color: '#92400e' }}>
                        <b>{r.nota.estado === 'actualizado' ? '📄 Documento actualizado' : '⏳ Trámite aplazado'}</b>
                        {r.nota.motivo ? <> — {r.nota.motivo}</> : ''}
                        <span className="block text-[11px] opacity-80">{r.nota.por ? `${r.nota.por} · ` : ''}{r.nota.fecha ? fFecha(r.nota.fecha) : ''}</span>
                      </div>
                    )}
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button onClick={() => setNotaModal({ r, estado: 'actualizado' })}
                        className="rounded-lg py-2 text-xs font-extrabold text-white" style={{ background: primary }}>📄 Se actualizó</button>
                      <button onClick={() => setNotaModal({ r, estado: 'aplazado' })}
                        className="rounded-lg py-2 text-xs font-extrabold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)', border: `2px solid ${primary}` }}>⏳ Se aplazó</button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      {!soloRegistrar && (
                        <button onClick={() => setModalAsignar({ placa: r.placa, vehiculo_id: r.vehiculo_id, tipo: r.tipo, fecha_programada: r.fecha_programada, descripcion: r.descripcion })}
                          className="text-xs font-bold" style={{ color: 'rgb(var(--brand-600))' }}>➕ Programar seguimiento</button>
                      )}
                      {r.nota && <button onClick={() => guardarNotaVenc(r, '', '')} className="ml-auto text-xs font-bold" style={{ color: 'var(--app-text-soft)' }}>Quitar estado</button>}
                    </div>
                  </div>
                )
              })}
              {pendientes.length > 0 && fMant.periodo === 'todas' && (
                <p className="rounded-xl px-4 py-2.5 text-xs font-bold" style={{ background: '#f59e0b', color: '#3a2600' }}>⚠️ {pendientes.length} mantenimiento(s) por hacer (vencido/próximo). Los demás están al día.</p>
              )}
              {planesFiltrados.length === 0 ? (
                ((vencOculto || vencFiltrados.length === 0) && (
                  <p className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No hay mantenimientos en ese periodo. Usa <b>✓ Registrar mantenimiento</b> para subir uno{soloRegistrar ? '.' : <> o <b>➕ Agendar mantenimiento</b> para programar uno.</>}</p>
                ))
              ) : planesFiltrados.map(({ plan, veh, est, km }) => (
                <div key={plan.id} className="rounded-xl border px-3 py-3" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-base font-extrabold" style={{ color: 'var(--app-text)' }}>{veh?.placa || plan.placa || '—'}</span>
                    <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>Móvil {veh?.numero_interno || '—'}</span>
                    {plan.resultado === 'realizado'
                      ? <span className="ml-auto rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: '#16a34a', color: '#ffffff' }}>✓ Realizado</span>
                      : <span className="ml-auto rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: EST[est].bg, color: EST[est].color }}>{EST[est].label}</span>}
                  </div>
                  <p className="mt-1 text-sm font-bold" style={{ color: 'var(--app-text-soft)' }}>{plan.tipo}{plan.descripcion ? ` · ${plan.descripcion}` : ''}</p>
                  <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                    {plan.resultado === 'realizado'
                      ? <>Hecho: <b style={{ color: 'var(--app-text)' }}>{fFecha(plan.fecha_ejecucion || plan.fecha_programada)}</b></>
                      : <>Programado: {plan.fecha_programada ? <b style={{ color: 'var(--app-text)' }}>{fFecha(plan.fecha_programada)}</b> : '—'}</>}
                    {km !== '' ? <> · actual {Number(km).toLocaleString()} km</> : ''}
                  </p>
                  {plan.resultado !== 'realizado' && (
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      <button onClick={() => setModalResultado({ r: plan, tipo: 'realizado', nuevo: false })}
                        className="rounded-lg py-2 text-xs font-extrabold text-white" style={{ background: 'linear-gradient(135deg,#17d36f,#0e9488)' }}>✓ Se realizó</button>
                      <button onClick={() => setModalResultado({ r: plan, tipo: 'aplazado', nuevo: false })}
                        className="rounded-lg py-2 text-xs font-extrabold" style={{ background: '#f59e0b', color: '#3a2600' }}>⏳ Se aplazó</button>
                      <button onClick={() => setModalResultado({ r: plan, tipo: 'no_realizado', nuevo: false })}
                        className="rounded-lg py-2 text-xs font-extrabold text-white" style={{ background: '#dc2626' }}>✕ No se realizó</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {realizados.length === 0 ? (
                <p className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-surface)', color: 'var(--app-text-soft)' }}>No hay mantenimientos realizados en ese periodo.</p>
              ) : realizados.map((r) => (
                <div key={r.id} className="rounded-xl border px-3 py-2.5" style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)' }}>
                  <p className="text-sm font-bold" style={{ color: 'var(--app-text)' }}>{r._veh?.placa || r.placa || '—'} · {r.tipo || '—'}</p>
                  <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>{fFecha(r.fecha_ejecucion || r.fecha_programada)}{r.descripcion ? ` · ${r.descripcion}` : ''}{(r.respuestas?.ctot) ? ` · $ ${r.respuestas.ctot}` : ''}</p>
                </div>
              ))}
            </div>
          )}
        </div>
        {modalAsignar && <ModalMant empresa={empresa} base={modalAsignar} vehiculos={vehiculos} onClose={() => setModalAsignar(null)} onSaved={onSavedModal} />}
        {modalResultado && <ModalResultado empresa={empresa} accion={modalResultado} vehiculos={vehiculos} onClose={() => setModalResultado(null)} onSaved={onSavedModal} />}
        {notaModal && <ModalNotaVenc datos={notaModal} onClose={() => setNotaModal(null)} onGuardar={guardarNotaVenc} />}
        {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
      </div>
    )
  }

  // --- HOME: solo dos opciones ---
  const nVenc = pendientes.filter((p) => p.est === 'vencido').length
  return (
    <div className="min-h-screen" style={{ background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <Header />
      <div className="mx-auto -mt-2 max-w-xl px-4 py-5">
        <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>Hola,</p>
        <h1 className="font-display text-2xl font-extrabold" style={{ color: 'var(--app-text)', wordBreak: 'break-word' }}>{nombreUsuario || 'Mantenimiento'}</h1>

        <BannerAvisos empresaId={empresa?.id} rol="mantenimiento" className="mt-4" />

        <div className="mt-5 flex flex-col gap-3">
          <button onClick={() => setPantalla('preop')} className="flex items-center gap-4 rounded-2xl border px-5 py-5 text-left"
            style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
            <span className="text-3xl">📋</span>
            <span>
              <span className="block font-display text-lg font-extrabold">Preoperacional</span>
              <span className="block text-sm" style={{ color: 'var(--app-text-soft)' }}>Revisar y ver novedades de toda la empresa</span>
            </span>
            {sinPreop.length > 0 && !cargando && <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white" style={{ background: '#d97706' }}>{sinPreop.length}</span>}
          </button>

          <button onClick={() => setPantalla('ficha')} className="flex items-center gap-4 rounded-2xl px-5 py-5 text-left text-white shadow-glow" style={{ background: primary }}>
            <span className="text-3xl">🔧</span>
            <span>
              <span className="block font-display text-lg font-extrabold">Ficha de mantenimientos</span>
              <span className="block text-sm text-white/85">Registrar y ver todos los mantenimientos</span>
            </span>
            {nVenc > 0 && !cargando && <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white" style={{ background: '#ef4444' }}>{nVenc}</span>}
          </button>
        </div>

        <button onClick={activarAvisos} className="mt-4 w-full rounded-xl border px-4 py-3 text-left text-sm font-bold"
          style={{ borderColor: 'var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)' }}>
          🔔 Activar avisos en este teléfono
          <span className="block text-xs font-normal" style={{ color: 'var(--app-text-soft)' }}>Recibe una notificación cuando asignen un mantenimiento nuevo</span>
        </button>
        {avisoPush && <p className="mt-2 rounded-xl px-3 py-2 text-xs font-semibold" style={{ background: 'var(--app-surface-2)', color: 'var(--app-text)' }}>{avisoPush}</p>}

        <div className="mt-6"><SelectorTema /></div>
      </div>

      {modal === 'pass' && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModal('')} />}
    </div>
  )
}

// Registro de rutas del propietario (lectura): recorridos de SUS vehículos por día/semana/mes.
function RegistroRutas({ empresa, vehiculos, primary, onBack }) {
  const [vista, setVista] = useState('hoy')
  const [rodas, setRodas] = useState([])
  const hoyISO = fechaLocalISO()
  const placas = useMemo(() => new Set(vehiculos.map((v) => (v.placa || '').toUpperCase())), [vehiculos])

  const rangos = useMemo(() => {
    const d = new Date(hoyISO + 'T12:00:00'); const iso = (x) => fechaLocalISO(x)
    const off = (d.getDay() + 6) % 7; const lun = new Date(d); lun.setDate(d.getDate() - off)
    const dom = new Date(lun); dom.setDate(lun.getDate() + 6)
    const m1 = new Date(d.getFullYear(), d.getMonth(), 1); const m2 = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    return { hoy: [hoyISO, hoyISO], semana: [iso(lun), iso(dom)], mes: [iso(m1), iso(m2)] }
  }, [hoyISO])

  useEffect(() => {
    const starts = [rangos.semana[0], rangos.mes[0]].sort()[0]
    const ends = [rangos.semana[1], rangos.mes[1]].sort().slice(-1)[0]
    listRodamiento({ empresaId: empresa?.id, desde: starts, hasta: ends })
      .then((rs) => setRodas(rs.filter((r) => placas.has((r.placa || '').toUpperCase()))))
      .catch(() => setRodas([]))
  }, [empresa?.id, vehiculos.length])

  const [d1, d2] = rangos[vista]
  const items = rodas.filter((r) => r.fecha >= d1 && r.fecha <= d2).sort((a, b) => (a.fecha + (a.hora_inicial || '')).localeCompare(b.fecha + (b.hora_inicial || '')))
  const fechaCorta = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es', { weekday: 'short', day: '2-digit', month: 'short' })

  return (
    <div className="min-h-screen bg-cloud">
      <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: primary }}>
        <button onClick={onBack} className="text-sm font-semibold">← Volver</button>
        <span className="font-display text-base font-extrabold">🗓️ Registro de rutas</span>
      </header>
      <div className="mx-auto max-w-xl px-4 py-5">
        <div className="mb-3 flex gap-1.5">
          {[['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes']].map(([v, l]) => (
            <button key={v} onClick={() => setVista(v)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${vista === v ? 'bg-brand-500 text-white' : 'bg-white text-ink-soft'}`}>{l}</button>
          ))}
        </div>
        {items.length === 0 ? (
          <p className="rounded-xl bg-white px-4 py-3 text-sm text-ink-soft">No hay recorridos de tus vehículos {vista === 'hoy' ? 'hoy' : 'en este ' + vista}.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {items.map((r) => {
              const cancelado = r.estado === 'cancelado'
              return (
                <div key={r.id} className="rounded-xl border border-cloud-line bg-white px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold capitalize text-ink-soft">{fechaCorta(r.fecha)} · {r.placa}</span>
                    <span className="text-xs tabular-nums text-ink-soft">{(r.hora_inicial || '').slice(0, 5)}{r.hora_final ? `–${(r.hora_final || '').slice(0, 5)}` : ''}</span>
                  </div>
                  <p className="font-bold text-ink">{r.ruta || 'Sin ruta'}</p>
                  {(r.origen || r.destino) && <p className="text-xs text-ink-soft">{r.origen || '—'} → {r.destino || '—'}</p>}
                  <p className="text-xs text-ink-faint">
                    {r.conductor_nombre || 'Sin conductor'}
                    {cancelado ? <span className="ml-1 font-bold text-coral-500">· ✕ {r.motivo_cancelacion || 'Cancelado'}</span>
                      : r.hora_final ? <span className="ml-1 font-bold text-brand-600">· ✓ {r.tiempo || 'Terminado'}</span>
                        : <span className="ml-1 text-amber-600">· ⏳ pendiente</span>}
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// Hook de recordatorio: pide permiso de notificaciones y avisa mientras falte la preoperacional.
function useRecordatorio({ pendiente, empresa }) {
  useEffect(() => {
    if (!('Notification' in window)) return
    if (Notification.permission === 'default') { Notification.requestPermission().catch(() => {}) }
  }, [])

  useEffect(() => {
    if (!pendiente) return
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    const avisar = () => {
      try { new Notification('Preoperacional pendiente', { body: `Recuerda hacer la preoperacional en ${empresa?.nombre || 'tu empresa'}.`, icon: empresa?.logo_url || undefined }) } catch {}
    }
    avisar() // aviso inmediato al abrir con pendiente
    const t = setInterval(avisar, 2 * 60 * 60 * 1000) // cada 2 horas mientras la app esté abierta
    return () => clearInterval(t)
  }, [pendiente, empresa?.nombre])
}
