// Tema dinámico de Movtek (multiempresa / white-label).
// A partir del color de una empresa generamos toda la escala de tonos
// y la aplicamos como variables CSS, para que la app se repinte sola.

function hexToRgb(hex) {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const int = parseInt(full, 16)
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255]
}

const WHITE = [255, 255, 255]
const BLACK = [0, 0, 0]
const mix = (rgb, target, amt) => rgb.map((c, i) => Math.round(c + (target[i] - c) * amt))
const toVar = (rgb) => rgb.join(' ')

// Luminancia relativa (estándar WCAG) de un color, para medir contraste real.
function relLum(rgb) {
  const a = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) })
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
}
const DARK_INK = [10, 21, 18]   // texto oscuro casi negro
// Color de TEXTO legible encima de un tono de marca: elige blanco o texto oscuro,
// el que dé MÁS contraste. Así una empresa verde claro conserva texto oscuro y una
// azul oscuro usa blanco, siempre legible, cualquiera sea el color de la empresa.
function textoSobre(rgb) {
  const L = relLum(rgb)
  const cWhite = (1 + 0.05) / (L + 0.05)
  const cDark = (L + 0.05) / (relLum(DARK_INK) + 0.05)
  return cWhite >= cDark ? '#ffffff' : '#0a1512'
}

// Escala 50→900 a partir del color base (que ocupa el lugar 500).
function escala(hex) {
  const b = hexToRgb(hex)
  return {
    50: mix(b, WHITE, 0.9), 100: mix(b, WHITE, 0.8), 200: mix(b, WHITE, 0.62),
    300: mix(b, WHITE, 0.42), 400: mix(b, WHITE, 0.2), 500: b,
    600: mix(b, BLACK, 0.14), 700: mix(b, BLACK, 0.28), 800: mix(b, BLACK, 0.42), 900: mix(b, BLACK, 0.55),
  }
}

// Aplica el tema de una empresa: color principal + acento.
export function applyTheme({ primary, accent } = {}) {
  if (!primary) return
  const root = document.documentElement.style
  const b = escala(primary)
  Object.entries(b).forEach(([k, v]) => root.setProperty(`--brand-${k}`, toVar(v)))
  // Texto legible sobre cada tono clave de la marca (se calcula solo según claro/oscuro).
  root.setProperty('--on-brand-400', textoSobre(b[400]))
  root.setProperty('--on-brand-500', textoSobre(b[500]))
  root.setProperty('--on-brand-600', textoSobre(b[600]))
  const a = escala(accent || primary)
  root.setProperty('--accent-400', toVar(a[400]))
  root.setProperty('--accent-500', toVar(a[500]))
  root.setProperty('--accent-600', toVar(a[600]))
}
