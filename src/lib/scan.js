// Convierte una o varias fotos (dataURL de imagen) en un ÚNICO PDF (dataURL).
// Cada foto queda como una página tamaño carta, centrada y ajustada al ancho.
// Sirve para "escanear" documentos con la cámara del teléfono.

function cargarImg(dataUrl) {
  return new Promise((res, rej) => {
    const im = new Image()
    im.onload = () => res(im)
    im.onerror = rej
    im.src = dataUrl
  })
}

// Redibuja la foto en un canvas para normalizar el formato a JPEG (más liviano) y,
// si es enorme, la reduce para que el PDF no pese de más.
async function normalizar(dataUrl, maxLado = 1600) {
  const img = await cargarImg(dataUrl)
  let w = img.naturalWidth || 1000, h = img.naturalHeight || 1400
  const sc = Math.min(1, maxLado / Math.max(w, h))
  w = Math.max(1, Math.round(w * sc)); h = Math.max(1, Math.round(h * sc))
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, h)
  return { dataUrl: cv.toDataURL('image/jpeg', 0.82), w, h }
}

export async function imagenesAPdf(dataUrls = []) {
  const fotos = (dataUrls || []).filter(Boolean)
  if (!fotos.length) throw new Error('No hay fotos para el PDF.')
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 8
  for (let i = 0; i < fotos.length; i++) {
    if (i > 0) doc.addPage()
    const im = await normalizar(fotos[i])
    const maxW = W - 2 * M, maxH = H - 2 * M
    const ratio = im.w / im.h
    let w = maxW, h = maxW / ratio
    if (h > maxH) { h = maxH; w = maxH * ratio }
    const x = (W - w) / 2, y = (H - h) / 2
    try { doc.addImage(im.dataUrl, 'JPEG', x, y, w, h) } catch {}
  }
  return doc.output('datauristring')   // dataURL application/pdf
}
