import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

// Botón de ELIMINAR visible SOLO para el superadministrador.
// Pide confirmación (la acción no se puede deshacer) y llama a onConfirm().
// Uso: <BotonEliminar nombre="este vehículo" onConfirm={async () => { await deleteVehiculo(id); recargar() }} />
export default function BotonEliminar({ onConfirm, nombre = 'este registro', className = '', solo = 'icono' }) {
  const { esAdmin } = useAuth()
  const [busy, setBusy] = useState(false)
  if (!esAdmin) return null

  const click = async (e) => {
    e?.stopPropagation?.()
    if (busy) return
    if (!window.confirm(`¿Eliminar ${nombre}?\n\nEsta acción NO se puede deshacer.`)) return
    setBusy(true)
    try {
      await onConfirm?.()
    } catch (err) {
      alert('No se pudo eliminar: ' + (err?.message || err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={click}
      disabled={busy}
      title="Eliminar"
      aria-label={`Eliminar ${nombre}`}
      className={`inline-flex items-center gap-1 rounded-lg border border-coral-400/40 bg-coral-400/15 px-2.5 py-1.5 text-xs font-semibold text-coral-500 transition hover:bg-coral-400/25 disabled:opacity-50 ${className}`}
    >
      <span aria-hidden>🗑</span>
      {solo === 'texto' || solo === 'ambos' ? <span>{busy ? 'Eliminando…' : 'Eliminar'}</span> : (busy ? <span>…</span> : null)}
    </button>
  )
}
