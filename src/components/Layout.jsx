import { useState, useEffect } from 'react'
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import Logo from './Logo'
import Icon from './Icon'
import ModalCambiarPass from './ModalCambiarPass'
import { esConfigurable, moduloHabilitado } from '../lib/modulos'
import SelectorEmpresaUsuario from './SelectorEmpresaUsuario'
import SelectorEmpresaAdmin from './SelectorEmpresaAdmin'
import SelectorTemaFlotante from './SelectorTemaFlotante'
import SelectorTema from './SelectorTema'
import MenuTema from './MenuTema'
import AvisoActualizacion from './AvisoActualizacion'
import AlertaAlmacenamiento from './AlertaAlmacenamiento'
import AvisoDocsPendientes from './AvisoDocsPendientes'
import BannerAvisos from './BannerAvisos'

// Menú lateral. Cada item define qué roles lo ven (roles: admin, operativo, propietario).
const nav = [
  { to: '/inicio', label: 'Inicio', icon: 'home', end: true, roles: ['admin', 'operativo', 'propietario', 'mantenimiento', 'contabilidad'] },
  { to: '/clientes', label: 'Clientes maestros', icon: 'clientes', roles: ['admin', 'operativo'] },
  { to: '/conductores', label: 'Conductores', icon: 'conductor', roles: ['admin', 'operativo', 'propietario'] },
  { to: '/propietarios', label: 'Propietarios', icon: 'propietario', roles: ['admin', 'operativo'] },
  { to: '/transportadoras', label: 'Empresas transp.', icon: 'transportadora', roles: ['admin', 'operativo'] },
  { to: '/vehiculos', label: 'Vehículos', icon: 'vehiculo', roles: ['admin', 'operativo', 'propietario', 'mantenimiento'] },
  { to: '/destinos', label: 'Matriz destinos', icon: 'mapa', roles: ['admin', 'operativo'] },
  { to: '/fuec', label: 'FUEC', icon: 'fuec', roles: ['admin', 'operativo', 'propietario'] },
  { to: '/preoperacionales', label: 'Preoperacionales', icon: 'checklist', roles: ['admin', 'operativo', 'propietario', 'mantenimiento'] },
  { to: '/rodamiento', label: 'Plan de rodamiento', icon: 'rodamiento', roles: ['admin', 'operativo', 'propietario'] },
  { to: '/mantenimiento', label: 'Ficha de mantenimiento', icon: 'mantenimiento', roles: ['admin', 'admin_empresa', 'operativo', 'mantenimiento'] },
  { to: '/cobros', label: 'Cobros', icon: 'fuec', roles: ['admin', 'admin_empresa', 'contabilidad', 'propietario'] },
  { to: '/empresas', label: 'Empresas', icon: 'empresa', roles: ['admin'] },
  { to: '/facturacion', label: 'Facturación Movtek', icon: 'reportes', roles: ['admin'] },
  { to: '/usuarios', label: 'Usuarios', icon: 'usuarios', roles: ['admin'] },
  { to: '/permisos', label: 'Permisos por rol', icon: 'permisos', roles: ['admin'] },
  { to: '/contenido', label: 'Contenido del sitio', icon: 'contenido', roles: ['admin'] },
  { to: '/cotizaciones', label: 'Cotizaciones', icon: 'cotizacion', roles: ['admin'] },
  { to: '/almacenamiento', label: 'Almacenamiento', icon: 'almacenamiento', roles: ['admin'] },
  { to: '/historial', label: 'Historial', icon: 'libro', roles: ['admin'] },
  { to: '/reportes', label: 'Reportes', icon: 'reportes', roles: ['admin', 'admin_empresa', 'operativo', 'propietario'] },
  { to: '/avisos', label: 'Avisos', icon: 'megafono', roles: ['admin', 'admin_empresa', 'operativo'] },
]

const ROLES_UI = [
  { value: '', label: 'Administrador (tú)' },
  { value: 'operativo', label: 'Operativo' },
  { value: 'contabilidad', label: 'Contabilidad' },
  { value: 'propietario', label: 'Propietario' },
  { value: 'mantenimiento', label: 'Mantenimiento' },
]

export default function Layout() {
  const { user, logout, demo, rol, rolReal, verComo, setVerComo, nombreUsuario, usernameUsuario, actualizarPassword } = useAuth()
  const { empresa } = useEmpresa()
  const [modalPass, setModalPass] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const enInicio = pathname === '/inicio'
  // Cerrar el menú del celular al cambiar de página.
  useEffect(() => { setMenuOpen(false) }, [pathname])
  const email = user?.email || 'socio@movtek.app'
  // Mostrar el nombre; si no hay, el nombre de usuario; si no, el correo.
  const mostrar = nombreUsuario || usernameUsuario || email
  const initial = mostrar[0]?.toUpperCase() || 'M'
  // El Administrador de empresa ve todo lo que ve el admin, salvo lo del sistema Movtek.
  const SISTEMA_SOLO = ['/empresas', '/facturacion', '/almacenamiento', '/permisos', '/contenido', '/cotizaciones']
  const navVisible = nav.filter((item) => {
    const def = !item.roles ? true
      : item.roles.includes(rol) ? true
        : (rol === 'admin_empresa' && item.roles.includes('admin') && !SISTEMA_SOLO.includes(item.to)) ? true
          : false
    // Permisos por empresa: SOLO para módulos configurables y roles distintos de superadmin.
    if (rol !== 'admin' && esConfigurable(item.to)) return moduloHabilitado(empresa, rol, item.to)
    return def
  })

  return (
    <>
      {/* Selector de tema flotante (solo PC): va FUERA de la grilla a propósito. Es un elemento
          flotante (position:fixed), así que NO debe ser hijo de la grilla; si no, su contenedor
          ocuparía la primera columna (250px) y descuadraría el menú y el contenido. */}
      <div className="hidden md:block"><SelectorTemaFlotante /></div>
    <div className="grid min-h-full grid-rows-[auto_1fr] md:grid-cols-[250px_1fr] md:grid-rows-1 print:block">
      {/* Barra superior (móvil) — con cambiar contraseña y salir, como en la app del conductor. */}
      <header className="app-topbar col-span-full flex min-w-0 items-center gap-2 border-b border-cloud-line bg-white px-3 py-3 md:hidden print:hidden">
        <button onClick={() => setMenuOpen(true)} title="Menú" aria-label="Abrir menú"
          className="-ml-1 grid h-9 w-9 flex-none place-items-center rounded-xl bg-cloud text-ink-soft hover:text-ink">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
        </button>
        {!enInicio && (
          <button onClick={() => navigate(-1)} title="Atrás" aria-label="Atrás"
            className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-cloud text-ink-soft hover:text-ink">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
        )}
        {/* El logo se limita para que un logo ancho no empuje la cabecera fuera de pantalla. */}
        <div className="flex min-w-0 shrink items-center overflow-hidden [&_img]:!h-8 [&_img]:!max-w-[88px]">
          <Logo />
        </div>
        <SelectorEmpresaUsuario compact className="ml-1 min-w-0 max-w-[34vw] shrink" />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <MenuTema />
          <button onClick={() => setModalPass(true)} title="Cambiar contraseña" aria-label="Cambiar contraseña"
            className="grid h-9 w-9 place-items-center rounded-xl bg-cloud text-base text-ink-soft hover:text-ink">🔑</button>
          <button onClick={logout} title="Cerrar sesión"
            className="rounded-xl bg-cloud px-3.5 py-2 text-sm font-bold text-ink-soft hover:text-coral-500">Salir</button>
        </div>
      </header>

      {/* Menú del celular (cajón lateral) — da acceso a TODOS los módulos */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden print:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <div className="absolute left-0 top-0 flex h-full w-[84%] max-w-xs flex-col overflow-y-auto bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center overflow-hidden [&_img]:!h-8 [&_img]:!max-w-[130px]"><Logo /></div>
              <button onClick={() => setMenuOpen(false)} aria-label="Cerrar menú" title="Cerrar"
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-cloud text-lg text-ink-soft hover:text-ink">✕</button>
            </div>

            {rolReal === 'admin' && <SelectorEmpresaAdmin className="mt-3" />}
            {rolReal !== 'admin' && <SelectorEmpresaUsuario className="mt-3" />}

            <nav className="mt-4 flex flex-col gap-1">
              {navVisible.map((item) =>
                item.soon ? (
                  <span key={item.label} className="flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-faint">
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                    <span className="ml-auto rounded-full bg-cloud px-2 py-0.5 text-[10px] font-bold text-ink-faint">pronto</span>
                  </span>
                ) : (
                  <NavLink key={item.label} to={item.to} end={item.end} onClick={() => setMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                        isActive ? 'bg-brand-500 text-white shadow-glow' : 'text-ink-soft hover:bg-cloud hover:text-ink'
                      }`}>
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                  </NavLink>
                )
              )}
            </nav>

            {rolReal === 'admin' && (
              <a href="/apk/movtek.apk" download
                className="mt-3 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm font-bold text-brand-600 transition hover:bg-brand-100">
                <span className="text-base">📲</span>
                <span>Descargar app Movtek</span>
              </a>
            )}

            {rolReal === 'admin' && (
              <label className="mt-4 block">
                <span className="mb-1 block px-1 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Ver como</span>
                <select className="w-full rounded-xl border border-cloud-line bg-cloud px-3 py-2 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-400"
                  value={verComo} onChange={(e) => setVerComo(e.target.value)}>
                  {ROLES_UI.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
            )}

            {/* Tema: Automático / Claro / Oscuro (también dentro del menú del celular) */}
            <SelectorTema />

            <div className="mt-4 flex items-center gap-3 border-t border-cloud-line pt-3">
              <div className="grid h-9 w-9 flex-none place-items-center rounded-full bg-brand-100 font-bold text-brand-600">{initial}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-ink" title={email}>{mostrar}</p>
                <p className="text-[11px] text-ink-faint">{rol === 'admin' ? 'Superadministrador' : rol === 'admin_empresa' ? 'Administrador' : rol === 'operativo' ? 'Operativo' : rol === 'contabilidad' ? 'Contabilidad' : rol === 'mantenimiento' ? 'Mantenimiento' : 'Propietario'}</p>
              </div>
              <button onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión" className="flex-none text-ink-faint hover:text-coral-500">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Menú lateral */}
      <aside className="hidden border-r border-cloud-line bg-white p-4 md:flex md:flex-col md:sticky md:top-0 md:h-screen md:overflow-y-auto print:hidden">
        <div className="px-2 py-2"><Logo /></div>

        {/* Selector de empresa activa: la superadmin cambia de empresa SIN cerrar sesión. */}
        {rolReal === 'admin' && <SelectorEmpresaAdmin className="mt-3" />}

        {/* Selector para usuarios que pertenecen a varias empresas (cambiar sin cerrar sesión). */}
        {rolReal !== 'admin' && <SelectorEmpresaUsuario className="mt-3" />}

        <nav className="mt-4 flex flex-col gap-1">
          {navVisible.map((item) =>
            item.soon ? (
              <span key={item.label} className="flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-faint">
                <Icon name={item.icon} />
                <span>{item.label}</span>
                <span className="ml-auto rounded-full bg-cloud px-2 py-0.5 text-[10px] font-bold text-ink-faint">pronto</span>
              </span>
            ) : (
              <NavLink key={item.label} to={item.to} end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    isActive ? 'bg-brand-500 text-white shadow-glow' : 'text-ink-soft hover:bg-cloud hover:text-ink'
                  }`}>
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </NavLink>
            )
          )}
        </nav>

        {/* Descargar la app de Movtek (APK) — solo superadmin */}
        {rolReal === 'admin' && (
          <a href="/apk/movtek.apk" download
            className="mt-3 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm font-bold text-brand-600 transition hover:bg-brand-100">
            <span className="text-base">📲</span>
            <span>Descargar app Movtek</span>
          </a>
        )}

        {/* Ver como (solo para el administrador real, para probar los roles) */}
        {rolReal === 'admin' && (
          <label className="mt-4 block">
            <span className="mb-1 block px-1 text-[11px] font-bold uppercase tracking-wide text-ink-faint">Ver como</span>
            <select className="w-full rounded-xl border border-cloud-line bg-cloud px-3 py-2 text-sm font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand-400"
              value={verComo} onChange={(e) => setVerComo(e.target.value)}>
              {ROLES_UI.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
        )}

        {/* Tema (solo PC): Automático / Claro / Oscuro. En la app/APK siempre es oscuro. */}
        <div className="mt-auto"><SelectorTema /></div>

        <div className="mt-3 flex items-center gap-3 rounded-xl border border-cloud-line p-3">
          <div className="grid h-9 w-9 flex-none place-items-center rounded-full bg-brand-100 font-bold text-brand-600">{initial}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-ink" title={email}>{mostrar}</p>
            <p className="text-[11px] text-ink-faint">{rol === 'admin' ? 'Superadministrador' : rol === 'admin_empresa' ? 'Administrador' : rol === 'operativo' ? 'Operativo' : rol === 'contabilidad' ? 'Contabilidad' : rol === 'mantenimiento' ? 'Mantenimiento' : 'Propietario'}{demo ? ' · demo' : ''}</p>
          </div>
          <button onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión" className="flex-none text-ink-faint hover:text-coral-500">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
          </button>
        </div>
        <p className="mt-2 text-center text-[10px] font-semibold text-ink-faint">con tecnología de Movtek</p>
      </aside>

      {/* Contenido */}
      <main className="min-w-0 overflow-x-hidden px-4 py-6 md:px-8">
        <div className="mx-auto max-w-5xl">
          {rolReal === 'admin' && <AvisoActualizacion />}
          {rolReal === 'admin' && <AlertaAlmacenamiento />}
          <BannerAvisos empresaId={empresa?.id} rol={rol} className="mb-5" />
          <AvisoDocsPendientes />
          <Outlet />
        </div>
      </main>

      {modalPass && <ModalCambiarPass actualizarPassword={actualizarPassword} onClose={() => setModalPass(false)} />}
    </div>
    </>
  )
}
