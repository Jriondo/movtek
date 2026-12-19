import { supabase, isSupabaseConfigured } from './supabase'

export const BUCKET = 'movtek'
export const esDataUrl = (s) => typeof s === 'string' && s.startsWith('data:')

function dataUrlToBlob(dataUrl) {
  const [meta, b64] = dataUrl.split(',')
  const mime = (meta.match(/data:(.*?);base64/) || [])[1] || 'image/png'
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return { blob: new Blob([arr], { type: mime }), mime }
}

// Sube una imagen dataURL a Supabase Storage y devuelve la URL pública.
// Si no hay Supabase o algo falla, devuelve el dataURL original (no rompe el guardado).
export async function subirDataUrl(dataUrl, ruta) {
  if (!isSupabaseConfigured || !esDataUrl(dataUrl)) return dataUrl
  try {
    const { blob, mime } = dataUrlToBlob(dataUrl)
    const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { upsert: true, contentType: mime })
    if (error) throw error
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(ruta)
    return data?.publicUrl || dataUrl
  } catch (e) {
    console.warn('No se pudo subir a Storage (' + ruta + '):', e?.message || e)
    return dataUrl   // se queda como estaba; el guardado no falla
  }
}

// Nombre de archivo IMPOSIBLE de adivinar (evita que un atacante tantee enlaces).
// Usa UUID criptográfico; si no está disponible, cae a un aleatorio largo.
const rid = () => {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID() } catch {}
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12)
}
export const subirFirma = (dataUrl, empresaId) => subirDataUrl(dataUrl, `firmas/${empresaId || 'gen'}/${rid()}.png`)
export const subirLogo = (dataUrl, clave) => subirDataUrl(dataUrl, `logos/${(clave || rid()).toString().replace(/[^a-z0-9_-]/gi, '')}.png`)

// Evidencia de mantenimiento (foto o PDF) a partir de un dataURL; devuelve la URL pública.
export function subirEvidenciaMant(dataUrl, empresaId) {
  const ext = /application\/pdf/.test(dataUrl.slice(0, 40)) ? 'pdf' : (/(jpe?g)/i.test(dataUrl.slice(0, 30)) ? 'jpg' : 'png')
  return subirDataUrl(dataUrl, `mantenimiento/${empresaId || 'gen'}/${rid()}.${ext}`)
}

// Documento de la hoja de vida del vehículo (PDF) o foto (PNG/JPG).
export function subirDocumentoVehiculo(dataUrl, empresaId) {
  const ext = /application\/pdf/.test(dataUrl.slice(0, 40)) ? 'pdf' : (/(jpe?g)/i.test(dataUrl.slice(0, 30)) ? 'jpg' : 'png')
  return subirDataUrl(dataUrl, `documentos/${empresaId || 'gen'}/${rid()}.${ext}`)
}

// Soporte / comprobante de un pago (foto o PDF).
export function subirComprobantePago(dataUrl, empresaId) {
  const ext = /application\/pdf/.test(dataUrl.slice(0, 40)) ? 'pdf' : (/(jpe?g)/i.test(dataUrl.slice(0, 30)) ? 'jpg' : 'png')
  return subirDataUrl(dataUrl, `comprobantes/${empresaId || 'gen'}/${rid()}.${ext}`)
}

// Documento de una entidad (cliente/maestro, transportadora, conductor): PDF o foto.
export function subirDocumentoEntidad(dataUrl, empresaId, entidad = 'gen') {
  const ext = /application\/pdf/.test(dataUrl.slice(0, 40)) ? 'pdf' : (/(jpe?g)/i.test(dataUrl.slice(0, 30)) ? 'jpg' : 'png')
  const carpeta = String(entidad || 'gen').replace(/[^a-z0-9_-]/gi, '')
  return subirDataUrl(dataUrl, `documentos/${empresaId || 'gen'}/${carpeta}/${rid()}.${ext}`)
}

// Contenido del sitio (imágenes, videos o documentos) que sube el superadministrador.
// Detecta la extensión a partir del dataURL para que el archivo quede con su tipo correcto.
function extDeDataUrl(dataUrl) {
  const head = String(dataUrl || '').slice(0, 70).toLowerCase()
  if (head.includes('application/pdf')) return 'pdf'
  if (head.includes('image/png')) return 'png'
  if (head.includes('image/jpeg') || head.includes('image/jpg')) return 'jpg'
  if (head.includes('image/webp')) return 'webp'
  if (head.includes('image/gif')) return 'gif'
  if (head.includes('image/svg')) return 'svg'
  if (head.includes('video/mp4')) return 'mp4'
  if (head.includes('video/webm')) return 'webm'
  if (head.includes('video/quicktime')) return 'mov'
  if (head.includes('msword') || head.includes('wordprocessingml')) return 'docx'
  return 'bin'
}
export function subirMedia(dataUrl, empresaId) {
  const ext = extDeDataUrl(dataUrl)
  return subirDataUrl(dataUrl, `sitio/${empresaId || 'landing'}/${rid()}.${ext}`)
}

// Sube el PDF de un FUEC (Blob) y devuelve la URL pública para compartir (p. ej. por WhatsApp).
// Devuelve null si no hay Supabase o si falla.
export async function subirFuecPdf(blob, empresaId) {
  if (!isSupabaseConfigured || !blob) return null
  try {
    const ruta = `fuec/${empresaId || 'gen'}/${rid()}.pdf`
    const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { upsert: true, contentType: 'application/pdf' })
    if (error) throw error
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(ruta)
    return data?.publicUrl || null
  } catch (e) {
    console.warn('No se pudo subir el FUEC a Storage:', e?.message || e)
    return null
  }
}
