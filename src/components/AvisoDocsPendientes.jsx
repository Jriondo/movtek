import { useEffect, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { listDocsPendientes } from '../lib/db'

// Aviso GLOBAL de documentos por revisar: queda fijo ARRIBA, en cualquier pantalla de la
// plataforma, mientras haya documentos subidos por propietarios/conductores sin aprobar.
// Antes el aviso vivía solo dentro del módulo Vehículos; ahora acompaña al administrador/
// operativo por toda la app y desaparece solo cuando no queda ninguno pendiente.
export default function AvisoDocsPendientes() {
  const { rol, esAdmin } = useAuth()
  const { empresa } = useEmpresa()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [cantidad, setCantidad] = useState(0)

  // Quién revisa/aprueba documentos: superadmin, administrador de empresa y operativo.
  const puedeGestionar = esAdmin || rol === 'admin' || rol === 'admin_empresa' || rol === 'operativo'

  useEffect(() => {
    if (!puedeGestionar) { setCantidad(0); return }
    let vivo = true
    async function cargar() {
      const docs = await listDocsPendientes({ empresaId: empresa?.id }).catch(() => [])
      if (vivo) setCantidad(docs.length)
    }
    cargar()
    // Se refresca al cambiar de pantalla, al volver a la pestaña y cada 25 s,
    // para que el número suba al subir un documento y baje al aprobarlo/rechazarlo.
    const onFoco = () => cargar()
    window.addEventListener('focus', onFoco)
    const t = setInterval(cargar, 25000)
    return () => { vivo = false; window.removeEventListener('focus', onFoco); clearInterval(t) }
  }, [puedeGestionar, empresa?.id, pathname])

  if (!puedeGestionar || cantidad < 1) return null

  // Si ya estamos en Vehículos (donde está la cola completa), no repetimos el botón de ir allá.
  const enVehiculos = pathname === '/vehiculos'

  return (
    <div className="sticky top-2 z-30 mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-amber-300 bg-amber-100 px-4 py-2.5 shadow-sm print:hidden">
      <span className="text-lg">📥</span>
      <p className="min-w-0 text-sm font-bold text-amber-900">
        Tienes {cantidad} documento{cantidad === 1 ? '' : 's'} por revisar
        <span className="font-semibold text-amber-800"> · subido{cantidad === 1 ? '' : 's'} por propietarios o conductores.</span>
      </p>
      {!enVehiculos && (
        <button onClick={() => navigate('/vehiculos')}
          className="ml-auto rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-600">
          Revisar ahora
        </button>
      )}
    </div>
  )
}
