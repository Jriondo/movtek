// Imagen de vista previa (Open Graph 1200x630) por empresa, DISTINTA para la app y la plataforma.
//  - Plataforma: degradado con el color de la empresa + etiqueta "PLATAFORMA".
//  - App:        degradado oscuro + etiqueta naranja "APP · CONDUCTORES".
// Los textos se dibujan como TRAZOS vectoriales con opentype.js: así las letras
// son geometría pura y no dependen de ninguna fuente del entorno (el librsvg que
// trae sharp en Vercel no respeta @font-face y el texto salía como cuadritos).
import sharp from 'sharp'
import opentype from 'opentype.js'
import { SANS_BOLD_B64 } from './_fontdata.js'

// La fuente se parsea una sola vez por arranque en frío.
let FONT = null
try {
  const b = Buffer.from(SANS_BOLD_B64, 'base64')
  FONT = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
} catch {}

const anchoTexto = (t, size) => (FONT ? FONT.getAdvanceWidth(t, size) : 0)

// Dibuja texto como <path>. align: 'left' | 'center'. Se encoge si no cabe en maxW.
function texto(t, x, y, size, fill, { op, align = 'left', maxW } = {}) {
  if (!FONT || !t) return ''
  let s = size
  if (maxW) {
    const w = anchoTexto(t, size)
    if (w > maxW) s = Math.max(12, Math.floor(size * (maxW / w)))
  }
  let px = x
  if (align === 'center') px = x - anchoTexto(t, s) / 2
  const d = FONT.getPath(t, px, y, s).toPathData(1)
  const o = op != null ? ` fill-opacity="${op}"` : ''
  return `<path d="${d}" fill="${fill}"${o}/>`
}

// Oscurece un color hex (f=0.7 => 70% del brillo).
function oscurecer(hex, f) {
  let h = String(hex).replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = (i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * f)))
  return '#' + [n(0), n(2), n(4)].map((v) => v.toString(16).padStart(2, '0')).join('')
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
  const W = 1200, H = 630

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
        const dominio = slug ? `${slug}.movtek.co` : 'movtek.co'

        // Paleta según sea app o plataforma.
        const gTop = esApp ? '#0b1220' : colorEmp
        const gBot = esApp ? '#1e293b' : oscurecer(colorEmp, 0.62)
        const etiqueta = esApp ? 'APP · CONDUCTORES' : 'PLATAFORMA'
        const pillFill = esApp ? '#f97316' : '#ffffff'
        const pillText = esApp ? '#0b1220' : oscurecer(colorEmp, 0.78)

        // Tarjeta blanca con el logo.
        const cardW = 720, cardH = 300, cardX = (W - cardW) / 2, cardY = 66
        const pad = 40
        const logoPng = await sharp(buf)
          .resize(cardW - pad * 2, cardH - pad * 2, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
          .png().toBuffer()

        // Pastilla de la etiqueta (centrada).
        const pillTxtSize = 30
        const pillW = anchoTexto(etiqueta, pillTxtSize) + 72
        const pillH = 56, pillX = (W - pillW) / 2, pillY = 398

        const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="g" x1="0" y1="0" x2="${W}" y2="${H}" gradientUnits="userSpaceOnUse">
              <stop offset="0" stop-color="${gTop}"/>
              <stop offset="1" stop-color="${gBot}"/>
            </linearGradient>
          </defs>
          <rect width="${W}" height="${H}" fill="url(#g)"/>
          <circle cx="1060" cy="120" r="300" fill="#ffffff" fill-opacity="0.05"/>
          <circle cx="120" cy="560" r="230" fill="#ffffff" fill-opacity="0.05"/>
          <rect x="${cardX + 8}" y="${cardY + 14}" width="${cardW}" height="${cardH}" rx="34" fill="#000000" fill-opacity="0.14"/>
          <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="34" fill="#ffffff"/>
          <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${pillFill}"/>
          ${texto(etiqueta, W / 2, pillY + 38, pillTxtSize, pillText, { align: 'center' })}
          ${texto(nombre, W / 2, 512, 46, '#ffffff', { align: 'center', maxW: W - 140 })}
          ${texto(dominio, W / 2, 566, 27, '#ffffff', { align: 'center', op: 0.8, maxW: W - 200 })}
        </svg>`

        const out = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
          .composite([
            { input: Buffer.from(svg), top: 0, left: 0 },
            { input: logoPng, top: cardY + pad, left: Math.round(cardX + pad) },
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
