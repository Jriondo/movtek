import { useEffect, useRef } from 'react'

// Mapa con la posición EN VIVO de varios vehículos (marcadores que se mueven).
// vehiculos: [{ id, lat, lng, placa, conductor, ruta }]. Crea el mapa una vez y
// solo mueve/añade/quita marcadores cuando cambian los datos (sin reiniciar el zoom).
export default function MapaEnVivo({ vehiculos = [], alto = 440 }) {
  const ref = useRef(null)
  const mapRef = useRef(null)
  const Lref = useRef(null)
  const markersRef = useRef({})
  const fitRef = useRef(false)

  useEffect(() => {
    let cancelado = false
    ;(async () => {
      try {
        await import('leaflet/dist/leaflet.css')
        const L = (await import('leaflet')).default
        if (cancelado || !ref.current || mapRef.current) return
        Lref.current = L
        const map = L.map(ref.current, { attributionControl: true, zoomControl: true })
        mapRef.current = map
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map)
        map.setView([4.6, -74.08], 5) // Colombia por defecto hasta tener posiciones
        setTimeout(() => { try { map.invalidateSize() } catch {} }, 180)
        pintar()
      } catch { /* noop */ }
    })()
    return () => { cancelado = true; try { if (mapRef.current) mapRef.current.remove() } catch {}; mapRef.current = null; markersRef.current = {} }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { pintar() }, [vehiculos]) // eslint-disable-line react-hooks/exhaustive-deps

  function esc(s) { return String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])) }
  function popup(v) { return `<b>${esc(v.placa) || 'Vehículo'}</b><br>${esc(v.conductor)}<br>${esc(v.ruta)}` }

  function pintar() {
    const L = Lref.current, map = mapRef.current
    if (!L || !map) return
    const vistos = new Set()
    const latlngs = []
    for (const v of vehiculos) {
      const lat = Number(v.lat), lng = Number(v.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
      vistos.add(String(v.id)); latlngs.push([lat, lng])
      const m = markersRef.current[v.id]
      if (m) { m.setLatLng([lat, lng]); try { m.setPopupContent(popup(v)) } catch {} }
      else {
        markersRef.current[v.id] = L.circleMarker([lat, lng], { radius: 9, color: '#fff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 })
          .addTo(map).bindPopup(popup(v))
      }
    }
    for (const id of Object.keys(markersRef.current)) {
      if (!vistos.has(id)) { try { map.removeLayer(markersRef.current[id]) } catch {}; delete markersRef.current[id] }
    }
    if (!fitRef.current && latlngs.length) {
      fitRef.current = true
      try { latlngs.length > 1 ? map.fitBounds(latlngs, { padding: [40, 40] }) : map.setView(latlngs[0], 14) } catch {}
    }
  }

  return <div ref={ref} style={{ height: alto, width: '100%', borderRadius: 12, overflow: 'hidden', zIndex: 0 }} />
}
