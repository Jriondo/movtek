import { useEffect, useRef, useState } from 'react'

// Dibuja el recorrido (lista de puntos {lat,lng}) sobre un mapa de OpenStreetMap.
// Carga Leaflet de forma dinámica (solo cuando se muestra un mapa) para no pesar
// en la carga inicial de la app. Usa círculos como marcadores de inicio/fin para
// no depender de imágenes de íconos (que se rompen con los empaquetadores).
export default function MapaRecorrido({ puntos = [], alto = 280, className = '' }) {
  const ref = useRef(null)
  const mapRef = useRef(null)
  const [error, setError] = useState('')
  const pts = Array.isArray(puntos)
    ? puntos.filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))).map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }))
    : []

  useEffect(() => {
    let cancelado = false
    let map = null
    if (!ref.current || pts.length === 0) return
    ;(async () => {
      try {
        await import('leaflet/dist/leaflet.css')
        const L = (await import('leaflet')).default
        if (cancelado || !ref.current) return
        map = L.map(ref.current, { attributionControl: true, zoomControl: true })
        mapRef.current = map
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19, attribution: '© OpenStreetMap',
        }).addTo(map)

        const latlngs = pts.map((p) => [p.lat, p.lng])
        if (latlngs.length >= 2) {
          L.polyline(latlngs, { color: '#0ea5a0', weight: 5, opacity: 0.9 }).addTo(map)
        }
        // Inicio (verde) y fin (rojo).
        const inicio = latlngs[0], fin = latlngs[latlngs.length - 1]
        L.circleMarker(inicio, { radius: 7, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }).addTo(map).bindPopup('Inicio')
        if (latlngs.length >= 2) {
          L.circleMarker(fin, { radius: 7, color: '#fff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 }).addTo(map).bindPopup('Fin')
        }
        if (latlngs.length >= 2) map.fitBounds(latlngs, { padding: [24, 24] })
        else map.setView(inicio, 15)
        // Asegura el render correcto cuando el mapa aparece dentro de un modal.
        setTimeout(() => { try { map.invalidateSize() } catch {} }, 180)
      } catch (e) {
        if (!cancelado) setError('No se pudo cargar el mapa.')
      }
    })()
    return () => {
      cancelado = true
      try { if (map) map.remove() } catch {}
      mapRef.current = null
    }
    // Reconstruir solo cuando cambie la cantidad de puntos o el primero/último.
  }, [pts.length, pts[0]?.lat, pts[0]?.lng, pts[pts.length - 1]?.lat, pts[pts.length - 1]?.lng])

  if (pts.length === 0) {
    return (
      <div className={`grid place-items-center rounded-xl bg-cloud text-sm text-ink-faint ${className}`} style={{ height: alto }}>
        🗺️ Sin recorrido registrado.
      </div>
    )
  }
  return (
    <div className={className} style={{ position: 'relative' }}>
      <div ref={ref} style={{ height: alto, width: '100%', borderRadius: 12, overflow: 'hidden', zIndex: 0 }} />
      {error && <p className="mt-1 text-xs text-coral-500">{error}</p>}
    </div>
  )
}
