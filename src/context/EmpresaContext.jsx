import { createContext, useContext, useEffect, useState } from 'react'
import { listEmpresas, empresaMaestra, setActorHistorial, slugify } from '../lib/db'
import { applyTheme } from '../lib/theme'
import { useAuth } from './AuthContext'
import { SLUG_URL, SLUG_EMPRESA, EMP_PARAM } from '../lib/baseUrl'
const SLUG_ACTIVO = SLUG_EMPRESA || EMP_PARAM   // empresa por subdominio, por /e/slug o por el enlace (?emp=slug)

const esMaestraEmp = (e) => !!(e && (e.es_maestra || e.id === 'movtek' || (e.nombre || '').toLowerCase() === 'movtek'))
const baseDeEmpresa = (e) => esMaestraEmp(e) ? '' : (e?.slug || slugify(e?.nombre || ''))

// Color de marca por defecto de Movtek (azul). Se usa como respaldo para que una
// empresa SIN color no herede el verde (que parecía el de Santiago).
const MOVTEK_AZUL = '#1d4ed8'

// Pinta la barra superior del navegador / APK (meta theme-color) con el color de la
// empresa activa. Guarda el color por ORIGEN (en subdominio, es exclusivo de la empresa)
// para que el script temprano de index.html lo aplique al instante y no haya parpadeo.
function pintarBarra(color) {
  try {
    const c = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color || '') ? color : MOVTEK_AZUL
    let m = document.querySelector('meta[name="theme-color"]')
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m) }
    m.setAttribute('content', c)
    localStorage.setItem('mv_theme_color', c)
  } catch { /* noop */ }
}

// Empresa activa + aplicación de su tema (color de marca).
const EmpresaContext = createContext(null)
export const useEmpresa = () => useContext(EmpresaContext)

// Almacenamiento AISLADO por empresa (por el slug de la URL). Así dos pestañas de empresas
// distintas no se pisan la empresa activa ni su "foto" (marca).
const NS = SLUG_ACTIVO || 'root'
const LS_KEY = `movtek_empresa_${NS}`
const SNAP_KEY = `movtek_empresa_snap_${NS}`

// Guarda/lee una "foto" ligera de la empresa activa para pintar su marca
// (logo, nombre y color) desde la PRIMERA renderización, sin esperar la red.
// Así no aparece Movtek un instante antes de la empresa al actualizar.
function leerSnapshot() {
  try { const s = localStorage.getItem(SNAP_KEY); return s ? JSON.parse(s) : null } catch { return null }
}
function guardarSnapshot(e) {
  if (!e) return
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify({
      id: e.id, nombre: e.nombre, slug: e.slug, logo_url: e.logo_url,
      color_primario: e.color_primario, color_acento: e.color_acento,
      // Incluimos los permisos por rol para que el menú NO parpadee ni muestre lo que no debe
      // en la primera renderización (antes de que llegue la empresa completa por la red).
      modulos_rol: e.modulos_rol || null,
    }))
  } catch {}
}

export function EmpresaProvider({ children }) {
  const { rolReal, empresaIdUsuario, user } = useAuth() || {}
  const [empresas, setEmpresas] = useState([])
  // Arrancamos con la foto guardada → la marca correcta se ve de inmediato.
  const [empresa, setEmpresa] = useState(() => {
    const snap = leerSnapshot()
    if (snap) { applyTheme({ primary: snap.color_primario, accent: snap.color_acento }); pintarBarra(snap.color_primario) }
    return snap
  })

  // Deja registrado quién hace los cambios (para el historial).
  useEffect(() => { setActorHistorial({ usuario: user?.email || '', empresaId: empresa?.id || null }) }, [user?.email, empresa?.id])

  // El operativo y el propietario quedan fijados a su empresa: no pueden cambiarla.
  // El administrador de Movtek sí puede moverse entre todas.
  const bloqueado = !!rolReal && rolReal !== 'admin' && !!empresaIdUsuario

  // Elige la empresa activa inicial: si la URL es /e/<slug> (o el enlace trae ?emp=), esa manda.
  function elegirInicial(list) {
    if (SLUG_ACTIVO) {
      // Normaliza AMBOS lados: el slug guardado puede venir con mayúsculas/espacios.
      const porUrl = list.find((e) => slugify(e.slug || '') === SLUG_ACTIVO || slugify(e.nombre || '') === SLUG_ACTIVO)
      if (porUrl) return porUrl
      // Hay un slug explícito que no coincide con ninguna empresa: NO mostramos otra
      // empresa equivocada (p. ej. la última guardada). Dejamos la marca neutra (Movtek).
      return empresaMaestra(list)
    }
    let saved = null
    try { saved = localStorage.getItem(LS_KEY) } catch {}
    return list.find((e) => e.id === saved) || empresaMaestra(list)
  }

  async function recargarEmpresas() {
    const list = await listEmpresas()
    setEmpresas(list)
    setEmpresa((prev) => list.find((e) => e.id === prev?.id) || elegirInicial(list))
    return list
  }

  useEffect(() => {
    listEmpresas().then((list) => {
      setEmpresas(list)
      setEmpresa(elegirInicial(list))
    })
  }, [])

  // Si el usuario está fijado a una empresa, forzamos esa empresa activa.
  // OJO: SOLO en el dominio raíz (movtek.co). En el subdominio/ruta de una empresa
  // (SLUG_ACTIVO) MANDA la URL: la empresa NUNCA se cambia por la ficha del usuario.
  // Así el APK de una empresa jamás se "transforma" en otra al entrar un usuario ajeno.
  useEffect(() => {
    if (SLUG_ACTIVO) return
    if (!bloqueado || !empresas.length) return
    const mia = empresas.find((e) => e.id === empresaIdUsuario)
    if (mia && mia.id !== empresa?.id) setEmpresa(mia)
  }, [bloqueado, empresaIdUsuario, empresas, empresa?.id])

  // Cada vez que cambia la empresa, repintamos la plataforma con su color.
  useEffect(() => {
    if (!empresa) return
    applyTheme({ primary: empresa.color_primario, accent: empresa.color_acento })
    pintarBarra(empresa.color_primario)
    try { localStorage.setItem(LS_KEY, empresa.id) } catch {}
    guardarSnapshot(empresa)
    // Título e ícono de la pestaña del navegador según la empresa activa.
    try {
      document.title = empresa.nombre || 'Movtek'
      // El ícono (favicon) se CAMBIA SIEMPRE: si la empresa no tiene logo, usa el de la app.
      // Se quita el anterior y se crea uno nuevo para que el navegador lo refresque (evita el caché).
      const href = empresa.logo_url || '/icon-192.png'
      document.querySelectorAll("link[rel~='icon'], link[rel='shortcut icon'], link[rel='apple-touch-icon']").forEach((l) => l.remove())
      const link = document.createElement('link')
      link.rel = 'icon'
      link.href = href
      document.head.appendChild(link)
    } catch { /* noop */ }
  }, [empresa])

  function cambiarEmpresa(id) {
    if (bloqueado) return // el usuario fijado no puede cambiar de empresa
    const e = empresas.find((x) => x.id === id)
    if (!e) return
    try { localStorage.setItem(LS_KEY, e.id) } catch {}
    // La dirección debe reflejar la empresa (/e/<slug>) y abrir SU plataforma (/inicio).
    // La raíz "/" es la página pública; la plataforma de cada empresa vive en /inicio.
    const base = baseDeEmpresa(e)
    if (base !== SLUG_URL) { window.location.assign(base ? `/e/${base}/inicio` : '/inicio'); return }
    setEmpresa(e)
  }

  // Entrar a una empresa por su link (/e/slug): fija cuál empresa se verá al iniciar sesión.
  function entrarAEmpresa(emp) {
    if (!emp?.id) return
    try { localStorage.setItem(LS_KEY, emp.id) } catch {}
    // Si ya está cargada en la lista, la activamos de una.
    setEmpresa((prev) => (emp.id === prev?.id ? prev : (empresas.find((e) => e.id === emp.id) || emp)))
  }

  // Volver a la plataforma principal (Movtek).
  function irAMovtek() {
    const m = empresaMaestra(empresas)
    try { localStorage.setItem(LS_KEY, m?.id) } catch {}
    // Si venimos de /e/<slug>, volvemos a la plataforma de Movtek (/inicio) recargando.
    if (SLUG_URL) { window.location.assign('/inicio'); return }
    setEmpresa(m)
  }

  return (
    <EmpresaContext.Provider value={{ empresa, empresas, cambiarEmpresa, recargarEmpresas, entrarAEmpresa, irAMovtek, bloqueado }}>
      {children}
    </EmpresaContext.Provider>
  )
}
