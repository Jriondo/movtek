// Imagen de vista previa (Open Graph 1200x630) por empresa, DISTINTA para la app y la plataforma.
//  - Plataforma: logo + banda con el color de la empresa y "PLATAFORMA".
//  - App:        logo + banda oscura y "APP · CONDUCTORES".
// Los textos se convierten a TRAZOS vectoriales con opentype.js: así las letras
// son geometría pura y no dependen de ninguna fuente del entorno (el librsvg que
// trae sharp en Vercel no respeta @font-face, y el texto salía como cuadritos).
import sharp from 'sharp'
import opentype from 'opentype.js'
import { SANS_BOLD_B64 } from './_fontdata.js'

// La fuente se parsea una sola vez por arranque en frío.
let FONT = null
try {
  const b = Buffer.from(SANS_BOLD_B64, 'base64')
  FONT = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
} catch {}

// Devuelve un <path> con el texto ya dibujado (se encoge si no cabe en maxW).
function textoPath(texto, x, y, size, fill, opacity, maxW) {
  if (!FONT || !texto) return ''
  let s = size
  if (maxW) {
    const w = FONT.getAdvanceWidth(texto, size)
    if (w > maxW) s = Math.max(14, Math.floor(size * (maxW / w)))
  }
  const d = FONT.getPath(texto, x, y, s).toPathData(1)
  const op = opacity != null ? ` fill-opacity="${opacity}"` : ''
  return `<path d="${d}" fill="${fill}"${op}/>`
}

async function bufferDeLogo(logo) {
  if (typeof logo !== 'string') return null
  if (logo.startsWith('data:')) {
    const m = logo.match(/^data:([^;]+);base64,(.*)$/)
    return m ? Buffer.from(m[2], 'base64') : null
  }
  if (/^https?:\/\//.test(logo)) {
    const r = await fetch(logo)
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null
  }
  return null
}

export default async function handler(req, res) {
  const slug = (req.query.slug || '').toString().trim()
  const esApp = String(req.query.app || '') === '1'
  const W = 1200, H = 630, BAND = 180

  try {
    const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
    const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
    if (url && key && slug) {
      const r = await fetch(`${url}/rest/v1/empresas?slug=eq.${encodeURIComponent(slug)}&select=nombre,razon_social,logo_url,color_primario&limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      })
      const data = await r.json()
      const e = Array.isArray(data) && data[0]
      const buf = e && await bufferDeLogo(e.logo_url)
      if (buf) {
        const nombre = (e.nombre || e.razon_social || '').toUpperCase()
        const colorEmp = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(e.color_primario || '') ? e.color_primario : '#16a34a'
        // La app se ve distinta: banda oscura + etiqueta propia. La plataforma usa el color de la empresa.
        const bandColor = esApp ? '#0f172a' : colorEmp
        const etiqueta = esApp ? 'APP · CONDUCTORES' : 'PLATAFORMA'
        const acento = esApp ? '#f97316' : '#ffffff'

        // Logo centrado en la parte de arriba (sobre blanco).
        const logoPng = await sharp(buf)
          .resize(980, 300, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
          .png().toBuffer()

        const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="${H - BAND}" width="${W}" height="${BAND}" fill="${bandColor}"/>
          <rect x="0" y="${H - BAND}" width="14" height="${BAND}" fill="${acento}"/>
          ${textoPath(etiqueta, 64, H - BAND + 78, 56, '#ffffff', null, W - 128)}
          ${textoPath(nombre, 64, H - BAND + 134, 34, '#ffffff', 0.85, W - 128)}
        </svg>`

        const out = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
          .composite([
            { input: logoPng, top: 70, left: Math.round((W - 980) / 2) },
            { input: Buffer.from(svg), top: 0, left: 0 },
          ])
          .png().toBuffer()

        res.statusCode = 200
        res.setHeader('Content-Type', 'image/png')
        res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400')
        return res.end(out)
      }
    }
  } catch {}
  // Respaldo: ícono genérico.
  res.statusCode = 302
  res.setHeader('Location', '/icon-512.png')
  return res.end()
}
