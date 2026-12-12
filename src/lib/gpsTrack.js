// Buffer local del recorrido GPS de un servicio en curso.
// Se guarda en localStorage para que, si el conductor cierra y vuelve a abrir
// la app mientras la ruta sigue en curso, no se pierdan los puntos ya capturados.
const KEY = (id) => `mk_track_${id}`

export function leerTrack(id) {
  try { const v = JSON.parse(localStorage.getItem(KEY(id)) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
export function guardarTrack(id, pts) {
  try { localStorage.setItem(KEY(id), JSON.stringify(pts || [])) } catch {}
}
export function limpiarTrack(id) {
  try { localStorage.removeItem(KEY(id)) } catch {}
}
