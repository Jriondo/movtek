// Genera un comprobante / recibo de pago (PDF) para un cobro, con la marca de la empresa.
const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const hoyTxt = () => new Date().toLocaleDateString('es-CO')

// Convierte un color #hex a [r,g,b]. Si no es válido, usa el verde de marca.
function hexRgb(hex, def = [22, 163, 74]) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return def
  let h = m[1]
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

// Carga una imagen (URL pública o dataURL) y la devuelve SIEMPRE como PNG nítido
// { dataUrl, formato:'PNG', ratio }. Redibujarla en un canvas normaliza el formato
// (incluye WEBP, que jsPDF no dibuja bien) y mejora la nitidez del logo.
async function cargarImagen(url) {
  if (!url) return null
  try {
    let src = url
    if (!/^data:/.test(url)) {
      const resp = await fetch(url, { mode: 'cors' })
      const blob = await resp.blob()
      src = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob) })
    }
    const img = await new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = src })
    const ratio = (img.naturalWidth / img.naturalHeight) || 1
    try {
      const maxPx = 640
      let w = img.naturalWidth || 256, h = img.naturalHeight || 256
      const sc = Math.min(1, maxPx / Math.max(w, h))
      w = Math.max(1, Math.round(w * sc)); h = Math.max(1, Math.round(h * sc))
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h
      const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, h)
      return { dataUrl: cv.toDataURL('image/png'), formato: 'PNG', ratio }
    } catch {
      // Si el canvas queda "manchado" por CORS, usamos la imagen tal cual (según su formato).
      const head = src.slice(0, 40).toLowerCase()
      const formato = head.includes('png') ? 'PNG' : (head.includes('jpeg') || head.includes('jpg')) ? 'JPEG' : head.includes('webp') ? 'WEBP' : 'PNG'
      return { dataUrl: src, formato, ratio }
    }
  } catch { return null }
}

export async function descargarComprobanteCobro(empresa, c, propNombre = '') {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: [148, 210] }) // media carta vertical (A5)
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 14
  const brand = hexRgb(empresa?.color_primario)
  const logo = await cargarImagen(empresa?.logo_url)

  // ---------- Fondo suave ----------
  doc.setFillColor(247, 248, 251); doc.rect(0, 0, W, H, 'F')

  // ---------- Encabezado con color de la empresa ----------
  const headH = 46
  doc.setFillColor(...brand); doc.rect(0, 0, W, headH, 'F')
  // Franja inferior más oscura para dar profundidad
  doc.setFillColor(Math.round(brand[0] * 0.82), Math.round(brand[1] * 0.82), Math.round(brand[2] * 0.82))
  doc.rect(0, headH - 3, W, 3, 'F')

  let hx = M
  if (logo) {
    // Logo dentro de una tarjeta blanca redondeada (sirve para logos cuadrados o anchos).
    const box = 27, bx = M, by = (headH - box) / 2
    doc.setFillColor(255, 255, 255); doc.roundedRect(bx, by, box, box, 4.5, 4.5, 'F')
    const pad = 3.5, maxW = box - pad * 2, maxH = box - pad * 2
    let iw = maxW, ih = maxW / logo.ratio
    if (ih > maxH) { ih = maxH; iw = maxH * logo.ratio }
    try { doc.addImage(logo.dataUrl, logo.formato, bx + (box - iw) / 2, by + (box - ih) / 2, iw, ih) } catch {}
    hx = M + box + 7
  }

  // Nombre y datos de la empresa (texto blanco).
  let hy = logo ? 15 : 16
  doc.setFont('helvetica', 'bold'); doc.setFontSize(logo ? 14 : 16); doc.setTextColor(255, 255, 255)
  const nameLines = doc.splitTextToSize(empresa?.nombre || 'Empresa', W - hx - M)
  nameLines.forEach((p) => { doc.text(p, hx, hy); hy += (logo ? 6.2 : 7) })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255)
  if (empresa?.nit) { doc.text(`NIT: ${empresa.nit}`, hx, hy); hy += 4.5 }
  const dir = [empresa?.direccion, empresa?.ciudad].filter(Boolean).join(', ')
  if (dir) { doc.splitTextToSize(dir, W - hx - M).forEach((p) => { doc.text(p, hx, hy); hy += 4.2 }) }

  // ---------- Título ----------
  let y = headH + 12
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(30, 30, 40)
  doc.text('COMPROBANTE DE PAGO', W / 2, y, { align: 'center' })
  y += 6
  // Número en una "pastilla"
  const num = `N° ${(c.periodo || '')}-${(c.placa || '').replace(/\s/g, '')}`
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  const numW = doc.getTextWidth(num) + 10
  doc.setFillColor(237, 240, 247); doc.roundedRect(W / 2 - numW / 2, y - 4, numW, 7, 3.5, 3.5, 'F')
  doc.setTextColor(90, 98, 115); doc.text(num, W / 2, y, { align: 'center' })
  y += 12

  // ---------- Tarjeta con los datos ----------
  const filas = [
    ['Fecha de pago', c.fecha_pago || hoyTxt()],
    ['Propietario', propNombre || '—'],
    ['Vehículo', c.placa || '—'],
    ['Concepto', c.concepto || 'Mensualidad'],
    ['Periodo', c.periodo || '—'],
    ['Método', c.metodo || '—'],
  ]
  if (c.nota) filas.push(['Nota', c.nota])

  const rowH = 8
  const cardY = y
  const cardH = filas.length * rowH + 6
  doc.setFillColor(255, 255, 255); doc.setDrawColor(228, 231, 238)
  doc.roundedRect(M, cardY, W - 2 * M, cardH, 3, 3, 'FD')

  let ry = cardY + 3
  filas.forEach(([k, v], i) => {
    if (i % 2 === 1) { doc.setFillColor(248, 249, 252); doc.rect(M + 1, ry, W - 2 * M - 2, rowH, 'F') }
    const ty = ry + rowH / 2 + 1.6
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(120, 128, 145)
    doc.text(k, M + 5, ty)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(28, 32, 45)
    const vv = doc.splitTextToSize(String(v == null ? '—' : v), W - 2 * M - 48)
    doc.text(vv, M + 44, ty)
    ry += rowH
  })
  y = cardY + cardH + 10

  // ---------- Parte inferior ANCLADA al fondo (para que nunca se encime) ----------
  const dark = [Math.round(brand[0] * 0.8), Math.round(brand[1] * 0.8), Math.round(brand[2] * 0.8)]
  const bandH = 18
  const bandY = H - bandH                 // banda del pie
  const badgeCY = bandY - 12              // centro del sello PAGADO (bien separado de la banda)
  const totH = 17
  const totY = badgeCY - 11 - totH        // caja del total, encima del sello

  // Total destacado (acento lima + base con profundidad)
  doc.setFillColor(...brand); doc.roundedRect(M, totY, W - 2 * M, totH, 3.5, 3.5, 'F')
  doc.setFillColor(...dark); doc.roundedRect(M, totY + totH - 4, W - 2 * M, 4, 3.5, 3.5, 'F')
  doc.rect(M, totY + totH - 5.5, W - 2 * M, 2.5, 'F')
  doc.setFillColor(163, 230, 53); doc.roundedRect(M, totY, 2.6, totH, 1.3, 1.3, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255, 255, 255)
  doc.text('TOTAL PAGADO', M + 8, totY + totH / 2 + 1)
  doc.setFontSize(15.5)
  doc.text(money(c.monto), W - M - 6, totY + totH / 2 + 1.6, { align: 'right' })

  // Sello PAGADO (pastilla verde sólida + palomita blanca)
  const badge = 'PAGADO'
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5)
  const tW = doc.getTextWidth(badge)
  const bW = tW + 28, bH = 11
  doc.setFillColor(22, 163, 74); doc.roundedRect(W / 2 - bW / 2, badgeCY - bH / 2, bW, bH, 5.5, 5.5, 'F')
  const chk = W / 2 - tW / 2 - 6
  doc.setDrawColor(255, 255, 255); doc.setLineWidth(1)
  doc.line(chk - 2, badgeCY, chk - 0.3, badgeCY + 1.9)
  doc.line(chk - 0.3, badgeCY + 1.9, chk + 2.6, badgeCY - 2.2)
  doc.setLineWidth(0.2)
  doc.setTextColor(255, 255, 255); doc.text(badge, W / 2 + 3, badgeCY + 1, { align: 'center' })

  // Pie con banda de marca (el "fondo chévere" de abajo)
  doc.setFillColor(...brand); doc.rect(0, bandY, W, bandH, 'F')
  doc.setFillColor(163, 230, 53); doc.rect(0, bandY, W, 1.4, 'F')      // línea lima arriba
  doc.setFillColor(...dark); doc.rect(0, H - 2.5, W, 2.5, 'F')          // base más oscura
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(255, 255, 255)
  doc.text('¡Gracias por tu pago!', W / 2, bandY + 7.5, { align: 'center' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(214, 224, 233)
  doc.text(`Comprobante generado el ${hoyTxt()}  ·  Tecnología Movtek`, W / 2, bandY + 13, { align: 'center' })

  doc.save(`Comprobante_${(c.placa || '').replace(/[^a-z0-9]/gi, '')}_${c.periodo || ''}.pdf`)
}
