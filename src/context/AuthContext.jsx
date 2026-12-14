import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, supabaseAux, isSupabaseConfigured } from '../lib/supabase'
import { getUsuarioPorEmail, conductorRegistrable, saveUsuario, nombreConductor, correoDuplicado, getEmpresaPorSlug, empresasDeUsuario } from '../lib/db'
import { SLUG_EMPRESA, BASENAME } from '../lib/baseUrl'

// Para que el correo salga con la marca de la empresa DESDE DONDE se pidió (clave en multi-empresa).
const EMP_Q = SLUG_EMPRESA ? `?emp=${SLUG_EMPRESA}` : ''

// Señales de que la URL abierta es un enlace de RECUPERAR contraseña. Supabase puede
// devolver el dato en la consulta (?token_hash=...&type=recovery) o en el fragmento
// (#access_token=...&type=recovery) según el flujo, y si el dominio no está en la lista
// blanca puede dejarlo caer en la portada en vez de /nueva-password.
function urlEsRecuperacion() {
  try {
    const s = window.location.search || ''
    const h = window.location.hash || ''
    return /[?&]type=recovery/.test(s) || /[#&]type=recovery/.test(h) || /[?&]token_hash=/.test(s)
  } catch { return false }
}
// ¿Ya estamos en la pantalla de nueva contraseña?
function enNuevaPassword() {
  try { return /\/nueva-password(\/|$)/.test(window.location.pathname || '') } catch { return false }
}
// Lleva SIEMPRE a /nueva-password (conservando el token del enlace si viene como
// token_hash). Así el enlace de recuperar NUNCA entra directo a la plataforma con la
// sesión de recuperación, aunque Supabase lo haya dejado en otra ruta.
function irANuevaPassword() {
  try {
    if (enNuevaPassword()) return
    const base = (BASENAME && BASENAME !== '/') ? BASENAME : ''
    const m = (window.location.search || '').match(/[?&]token_hash=([^&#]+)/)
    const th = m ? `token_hash=${m[1]}` : ''
    const emp = SLUG_EMPRESA ? `emp=${SLUG_EMPRESA}` : ''
    const qs = [emp, th].filter(Boolean).join('&')
    window.location.replace(`${base}/nueva-password${qs ? `?${qs}` : ''}`)
  } catch {}
}

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

const DEMO_KEY = 'movtek_demo_user'
const VERCOMO_KEY = 'movtek_ver_como'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [rolReal, setRolReal] = useState('admin')       // rol según su usuario registrado
  const [propietarioId, setPropietarioId] = useState(null)
  const [empresaIdUsuario, setEmpresaIdUsuario] = useState(null) // empresa a la que pertenece el usuario
  const [empresasUsuario, setEmpresasUsuario] = useState([]) // todas las empresas donde tiene ficha activa (multi-empresa)
  const [conductorId, setConductorId] = useState(null)   // ficha de conductor (para la app de preoperacional)
  const [sinAcceso, setSinAcceso] = useState(false)     // true si su cuenta no tiene ficha activa
  const [empresaAjena, setEmpresaAjena] = useState(false) // true si su ficha es de OTRA empresa (aislamiento)
  const [nombreUsuario, setNombreUsuario] = useState('') // nombre para mostrar
  const [usernameUsuario, setUsernameUsuario] = useState('')
  const [verComo, setVerComoState] = useState(() => { try { return localStorage.getItem(VERCOMO_KEY) || '' } catch { return '' } })

  // Determina el rol del usuario a partir de su correo (si existe en la tabla usuarios).
  // Rol por defecto cuando el usuario no tiene ficha: en demo admin (para probar),
  // en Supabase un rol NO administrativo por seguridad.
  const ROL_DEFECTO = isSupabaseConfigured ? 'propietario' : 'admin'

  async function cargarRol(u) {
    if (!u?.email) { setRolReal(ROL_DEFECTO); setPropietarioId(null); setEmpresaIdUsuario(null); setEmpresasUsuario([]); setConductorId(null); setSinAcceso(false); setEmpresaAjena(false); setNombreUsuario(''); setUsernameUsuario(''); return }
    try {
      // Si inició sesión en /e/<empresa>, preferimos su ficha de ESA empresa (clave en multi-empresa).
      let preferId = null
      if (SLUG_EMPRESA) { try { const e = await getEmpresaPorSlug(SLUG_EMPRESA); preferId = e?.id || null } catch {} }
      const reg = await getUsuarioPorEmail(u.email, preferId)
      // Todas las empresas donde el correo tiene ficha activa (para el selector multi-empresa).
      empresasDeUsuario(u.email).then(setEmpresasUsuario).catch(() => setEmpresasUsuario([]))
      if (reg && reg.estado !== 'inactivo') {
        // Aislamiento multi-empresa: dentro del subdominio/APK de una empresa, el usuario
        // SOLO entra si su ficha pertenece a ESA empresa. El superadmin Movtek (rol 'admin')
        // está exento porque administra todas las empresas.
        const ajena = !!SLUG_EMPRESA && !!preferId && (reg.rol || 'propietario') !== 'admin' && String(reg.empresa_id || '') !== String(preferId)
        if (ajena) {
          setEmpresaAjena(true); setSinAcceso(false)
          setRolReal(reg.rol || 'propietario'); setPropietarioId(null); setConductorId(null)
          setEmpresaIdUsuario(reg.empresa_id || null)
          setNombreUsuario(reg.nombre || ''); setUsernameUsuario(reg.username || '')
          return
        }
        setEmpresaAjena(false)
        let propId = reg.propietario_id || null
        // Autovinculación: si es propietario SIN ficha asignada, buscar su ficha por el correo
        // de acceso y vincularla. Así solo ve SUS vehículos aunque el usuario quedara sin vincular.
        if (!propId && (reg.rol || 'propietario') === 'propietario' && reg.empresa_id) {
          const p = await correoDuplicado({ tabla: 'propietarios', empresaId: reg.empresa_id, correo: u.email }).catch(() => null)
          if (p?.id) {
            propId = p.id
            try { await saveUsuario({ ...reg, propietario_id: p.id }) } catch {}
          }
        }
        setRolReal(reg.rol || 'propietario'); setPropietarioId(propId); setEmpresaIdUsuario(reg.empresa_id || null); setConductorId(reg.conductor_id || null); setSinAcceso(false)
        setNombreUsuario(reg.nombre || ''); setUsernameUsuario(reg.username || '')
        // Autovinculación de conductor EN SEGUNDO PLANO (no bloquea la carga): si el
        // usuario no tiene ficha de conductor vinculada, se busca por su correo y se
        // vincula. Así un propietario que ADEMÁS maneja ve Preoperacional/Rutas, sin
        // frenar la carga de FUEC/vehículos/conductores si la búsqueda tarda o falla.
        if (!reg.conductor_id && reg.empresa_id) {
          correoDuplicado({ tabla: 'conductores', empresaId: reg.empresa_id, correo: u.email })
            .then((c) => { if (c?.id) { setConductorId(c.id); saveUsuario({ ...reg, propietario_id: propId, conductor_id: c.id }).catch(() => {}) } })
            .catch(() => {})
        }
      } else if (isSupabaseConfigured) {
        // Con Supabase, sin ficha activa => sin acceso (p. ej. usuario eliminado o inactivado).
        setSinAcceso(true); setEmpresaAjena(false); setRolReal('propietario'); setPropietarioId(null); setEmpresaIdUsuario(null); setConductorId(null)
      } else {
        setSinAcceso(false); setEmpresaAjena(false); setRolReal('admin'); setPropietarioId(null); setEmpresaIdUsuario(null); setConductorId(null) // demo
      }
    } catch {
      // Error de consulta (red/RLS): no bloquear por un fallo temporal.
      setSinAcceso(false); setEmpresaAjena(false); setRolReal(ROL_DEFECTO); setPropietarioId(null); setEmpresaIdUsuario(null); setConductorId(null)
    }
  }

  useEffect(() => {
    if (isSupabaseConfigured) {
      // ENLACE DE RECUPERAR CONTRASEÑA: si la URL es de recuperación y no estamos ya en
      // /nueva-password, lo mandamos ahí ANTES de leer la sesión. Así el enlace nunca
      // "entra" a la plataforma con la sesión de recuperación; siempre cambia la clave.
      if (urlEsRecuperacion() && !enNuevaPassword()) { irANuevaPassword(); return }
      // Tope de seguridad: si la sesión tarda, no dejamos la app colgada en "Cargando".
      const safety = setTimeout(() => setLoading(false), 6000)
      ;(async () => {
        // GARANTÍA DE CIERRE: si llegamos desde "Salir" (?signedout=...), borramos
        // cualquier sesión que pudiera haber sobrevivido ANTES de leerla, para que
        // nunca "entre sola" con el usuario anterior. Luego limpiamos el parámetro.
        let vieneDeSalir = false
        try { vieneDeSalir = /[?&]signedout=/.test(window.location.search || '') } catch {}
        if (vieneDeSalir) {
          try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
          try {
            const purgar = (st) => { for (let i = st.length - 1; i >= 0; i--) { const k = st.key(i); if (k && (/^sb-/.test(k) || /-auth-token/.test(k))) st.removeItem(k) } }
            purgar(window.localStorage); purgar(window.sessionStorage)
          } catch {}
          try { const u2 = new URL(window.location.href); u2.searchParams.delete('signedout'); window.history.replaceState({}, '', u2.pathname + u2.search + u2.hash) } catch {}
        }
        try {
          const { data } = await supabase.auth.getSession()
          const u = data.session?.user ?? null
          setUser(u)
          // Esperamos a que el rol quede resuelto ANTES de quitar "Cargando". Así no se ve
          // un parpadeo con la vista por defecto (admin) mientras carga el rol real.
          try { await cargarRol(u) } finally { clearTimeout(safety); setLoading(false) }
        } catch { clearTimeout(safety); setLoading(false) }
      })()
      const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
        // Si Supabase detecta el token de recuperación (evento PASSWORD_RECOVERY), lo
        // llevamos a /nueva-password en vez de dejarlo "entrar" a la plataforma.
        if (_e === 'PASSWORD_RECOVERY' && !enNuevaPassword()) { irANuevaPassword(); return }
        const u = session?.user ?? null
        setUser(u); cargarRol(u)
      })
      return () => sub.subscription.unsubscribe()
    } else {
      try {
        const saved = localStorage.getItem(DEMO_KEY)
        if (saved) { const u = JSON.parse(saved); setUser(u); cargarRol(u) }
      } catch {}
      setLoading(false)
    }
  }, [])

  async function login(identificador, password) {
    if (isSupabaseConfigured) {
      let email = String(identificador || '').trim()
      // Si NO es un correo (no tiene @), es un nombre de usuario → resolvemos su correo
      // con un RPC seguro (anon no puede leer la tabla usuarios directamente).
      if (email && !email.includes('@')) {
        try {
          const { data: correo } = await supabase.rpc('email_por_identificador', { p_identificador: email })
          if (correo) email = correo
        } catch {}
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      await cargarRol(data.user)
      return data.user
    }
    const demo = { email: identificador || 'socio@movtek.app', demo: true }
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(demo)) } catch {}
    setUser(demo); await cargarRol(demo)
    return demo
  }

  // Crea la cuenta de acceso (para el autoregistro de propietarios desde el login).
  async function registrar(email, password) {
    if (isSupabaseConfigured) {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { emailRedirectTo: `${window.location.origin}/login${EMP_Q}`, data: { empresa_slug: SLUG_EMPRESA } },
      })
      if (error) throw error
      // Si hay sesión, entra; si no, es porque Supabase pide confirmar el correo.
      if (data.session && data.user) { setUser(data.user); await cargarRol(data.user) }
      return { user: data.user, needsConfirmation: !data.session }
    }
    await login(email, password)
    return { needsConfirmation: false }
  }

  // Crea el acceso (cuenta) de otro usuario y le envía el correo de verificación,
  // SIN cerrar la sesión del administrador (usa un cliente auxiliar).
  async function crearAccesoUsuario(email) {
    if (!isSupabaseConfigured) return { ok: true, demo: true }
    const tempPassword = 'Mv' + Math.random().toString(36).slice(2) + '!A9'
    const { data, error } = await supabaseAux.auth.signUp({
      email, password: tempPassword,
      options: { emailRedirectTo: `${window.location.origin}/nueva-password${EMP_Q}`, data: { empresa_slug: SLUG_EMPRESA } },
    })
    // Cierra la sesión auxiliar por si el proyecto no exige confirmación.
    try { await supabaseAux.auth.signOut() } catch {}
    if (error) {
      // Si la cuenta ya existía, enviamos el enlace para que ponga su contraseña.
      if ((error.message || '').toLowerCase().includes('already')) {
        try { await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/nueva-password${EMP_Q}` }) } catch {}
        return { ok: true, yaExiste: true }
      }
      return { ok: false, error: error.message }
    }
    // Supabase NO da error si el correo ya existe (por seguridad): lo detecta por 'identities' vacío.
    // En ese caso igual le mandamos un enlace para que entre / cree su contraseña.
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      try { await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/nueva-password${EMP_Q}` }) } catch {}
      return { ok: true, yaExiste: true }
    }
    return { ok: true, needsConfirmation: !data.session }
  }

  // Autoregistro del conductor desde la app: solo si ya existe su ficha Y tiene vehículo activo asignado.
  async function registrarConductor({ empresaId, documento, email, password, telefono = '', direccion = '' }) {
    const correoIn = String(email || '').trim()
    if (isSupabaseConfigured) {
      // La validación la hace una función SEGURA en la base (anon no puede leer conductores).
      const argsBase = { p_empresa_id: empresaId, p_documento: String(documento || '').trim(), p_email: correoIn }
      // Intenta con teléfono/dirección (versión nueva de la función en la base).
      let { data, error } = await supabase.rpc('registrar_conductor_auto', {
        ...argsBase, p_tel: String(telefono || '').trim(), p_dir: String(direccion || '').trim(),
      })
      // Si la base todavía tiene la versión vieja (sin esos campos), reintenta sin ellos.
      if (error && /could not find|does not exist|schema cache|without parameters|registrar_conductor_auto/i.test(error.message || '')) {
        ;({ data, error } = await supabase.rpc('registrar_conductor_auto', argsBase))
      }
      if (error) {
        // Si la función aún no existe en la base, avisa claro.
        if (/function .*registrar_conductor_auto.* does not exist|not find/i.test(error.message || '')) {
          return { ok: false, motivo: 'falta-rpc', error: error.message }
        }
        return { ok: false, motivo: 'error', error: error.message }
      }
      if (!data || data.ok === false) return { ok: false, motivo: data?.motivo || 'no-ficha' }
      const correo = data.correo || correoIn
      // Crea la cuenta de acceso (contraseña del conductor).
      const { data: s, error: e2 } = await supabase.auth.signUp({
        email: correo, password,
        options: { emailRedirectTo: `${window.location.origin}/login${EMP_Q}`, data: { empresa_slug: SLUG_EMPRESA } },
      })
      if (e2 && !(e2.message || '').toLowerCase().includes('already')) {
        return { ok: false, motivo: 'auth', error: e2.message }
      }
      if (s?.session && s?.user) { setUser(s.user); await cargarRol(s.user) }
      return { ok: true, needsConfirmation: !s?.session, email: correo }
    }

    // Modo demo (sin Supabase): validación local.
    const chk = await conductorRegistrable({ empresaId, documento })
    if (!chk.ok) return chk
    const c = chk.conductor
    const correo = String(email || c.correo || '').trim()
    if (!correo) return { ok: false, motivo: 'sin-correo' }
    try {
      await saveUsuario({ empresa_id: empresaId, nombre: nombreConductor(c), email: correo, rol: 'conductor', conductor_id: c.id, estado: 'activo' })
    } catch (e) { return { ok: false, motivo: 'guardar', error: e?.message } }
    const demo = { email: correo, demo: true }
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(demo)) } catch {}
    setUser(demo); await cargarRol(demo)
    return { ok: true, email: correo }
  }

  // Envía el enlace para restablecer la contraseña (olvido de contraseña).
  async function recuperarPassword(email) {
    if (!isSupabaseConfigured) throw new Error('demo: La recuperación de contraseña funciona cuando Supabase está conectado.')
    const redirectTo = `${window.location.origin}/nueva-password${EMP_Q}`
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    if (error) throw error
  }

  // Guarda la nueva contraseña (tras abrir el enlace de recuperación).
  async function actualizarPassword(password) {
    if (!isSupabaseConfigured) throw new Error('demo: Conecta Supabase para cambiar la contraseña.')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      // Supabase rechaza si la NUEVA es igual a la ACTUAL ("debe ser diferente a la
      // anterior"). Para quien la pone por primera vez eso confunde: su contraseña ya
      // quedó como la quería, así que lo tomamos como éxito (no bloqueamos el ingreso).
      const m = (error.message || '').toLowerCase()
      if (/different from the old|should be different|same.?password|new password/.test(m)) return
      throw error
    }
  }

  async function logout() {
    // Salimos de inmediato (limpiamos el estado local) y NO esperamos a la red:
    // así el botón "Salir" siempre funciona aunque la conexión esté lenta.
    try { localStorage.removeItem(DEMO_KEY) } catch {}
    // Limpia la "foto" de empresa del dominio raíz (movtek.co) para que el próximo
    // inicio de sesión no herede la marca de otra empresa (no ver otra empresa un instante).
    try { localStorage.removeItem('movtek_empresa_root'); localStorage.removeItem('movtek_empresa_snap_root') } catch {}
    // Limpia el "ver como" (previsualización de rol del admin): al reingresar debe partir de su rol real.
    try { localStorage.removeItem(VERCOMO_KEY) } catch {}
    setVerComoState('')
    setUser(null); setRolReal('admin'); setPropietarioId(null); setEmpresaIdUsuario(null); setEmpresasUsuario([]); setConductorId(null); setSinAcceso(false); setEmpresaAjena(false); setNombreUsuario(''); setUsernameUsuario('')
    // IMPORTANTE: detenemos el auto-refresco de token ANTES de borrar nada. Si un refresco
    // está en curso, Supabase podría volver a GUARDAR la sesión unos milisegundos
    // después de que la borramos y, al reingresar, "entrar sola" con la credencial
    // anterior sin pedir el ingreso. Al pararlo, eso ya no ocurre.
    if (isSupabaseConfigured) { try { supabase.auth.stopAutoRefresh() } catch {} }
    // PRIMERO borramos la sesión guardada en ESTE dispositivo (localStorage + sessionStorage).
    // Esto es instantáneo y no depende de internet, así que el cierre es inmediato y NO queda
    // rastro que reviva la sesión al reingresar.
    try {
      const purgar = (st) => {
        // Borra CUALQUIER rastro de sesión de Supabase (token, token troceado .0/.1,
        // verificadores PKCE, etc.), no solo "-auth-token", para que no quede nada que
        // reviva la sesión al reingresar.
        try { for (let i = st.length - 1; i >= 0; i--) { const k = st.key(i); if (k && (/^sb-/.test(k) || /-auth-token/.test(k))) st.removeItem(k) } } catch {}
      }
      purgar(window.localStorage)
      purgar(window.sessionStorage)
    } catch {}
    // Cierre en Supabase SIN esperar (fire-and-forget): el botón "Salir" cierra al instante
    // aunque la red —o el "lock" interno del navegador— esté lento o pegado. Como la sesión
    // local ya la borramos arriba, no importa cuánto tarde esto; no bloquea la salida.
    if (isSupabaseConfigured) { try { supabase.auth.signOut({ scope: 'local' }) } catch {} }
    // ¿Estamos en la APP del conductor (instalada o en /app)? Entonces "Salir" debe
    // regresar al INGRESO de la app (donde luego pone origen/destino), NO a la portada
    // pública. En la plataforma web sí vuelve a la portada de la empresa.
    try {
      const base = (BASENAME && BASENAME !== '/') ? BASENAME : ''
      let enApp = false
      try {
        const path = window.location.pathname || ''
        // OJO: estar INSTALADO (standalone) NO significa que sea la app del conductor.
        // La app de Movtek y las de cada empresa también se instalan. Si nos guiamos por
        // "standalone", al salir de la app de Movtek (que no tiene empresa) se iba a /app
        // y mostraba "Empresa no encontrada". La señal correcta es la RUTA: solo estamos
        // en la app del conductor cuando la ruta es /app.
        enApp = /\/app(\/|$)/.test(path)
      } catch { /* noop */ }
      // Destino de "Salir": en la app del conductor -> /app (su ingreso). En Movtek (sin
      // empresa) -> /login. En la plataforma de una empresa -> su portada pública.
      const destino = enApp ? `${base}/app` : (SLUG_EMPRESA ? `${base}/` : `${base}/login`)
      // Recarga FORZADA y no cacheable: el parámetro 'signedout' evita que el celular/APK
      // restaure la página anterior desde la caché de navegación (bfcache) y "reviva" la
      // sesión. 'replace' evita además que con "atrás" se vuelva a la pantalla ya cerrada.
      const sep = destino.includes('?') ? '&' : '?'
      window.location.replace(`${destino}${sep}signedout=${Date.now()}`)
    } catch { /* noop */ }
  }

  // "Ver como" permite que el admin previsualice la app con otro rol (solo demostración).
  function setVerComo(v) {
    setVerComoState(v || '')
    try { v ? localStorage.setItem(VERCOMO_KEY, v) : localStorage.removeItem(VERCOMO_KEY) } catch {}
  }

  const rol = (rolReal === 'admin' && verComo) ? verComo : rolReal
  const esAdmin = rol === 'admin'
  const esOperativo = rol === 'operativo'
  const esPropietario = rol === 'propietario'
  const esConductor = rol === 'conductor'
  const esMantenimiento = rol === 'mantenimiento'
  const esContabilidad = rol === 'contabilidad'

  return (
    <AuthContext.Provider value={{
      user, loading, login, logout, registrar, registrarConductor, recuperarPassword, actualizarPassword, crearAccesoUsuario, demo: !isSupabaseConfigured,
      rol, rolReal, esAdmin, esOperativo, esPropietario, esConductor, esMantenimiento, esContabilidad, propietarioId, conductorId, empresaIdUsuario, empresasUsuario, sinAcceso, empresaAjena,
      nombreUsuario, usernameUsuario,
      verComo, setVerComo,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
