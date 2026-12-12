// Informe de cobros / pagos en PDF, bien presentado, con la marca de la empresa.
const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')

function hexRgb(hex, def = [22, 163, 74]) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return def
  let h = m[1]
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

async function cargarLogo(url) {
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
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth || 256; cv.height = img.naturalHeight || 256
    cv.getContext('2d').drawImage(img, 0, 0)
    return { dataUrl: cv.toDataURL('image/png'), ratio }
  } catch { return null }
}

export async function descargarInformeCobros({ empresa, vista, ambito, rangoPago, filas, resumen, nombreProp, periodoLabel, cobroVencido, saldoCobro, estadoTexto, notaDe }) {
  const estadoDe = estadoTexto || ((r) => saldoCobro(r) <= 0 ? 'Pagado' : ((Number(r.abonado) || 0) > 0 ? 'Abono' : (cobroVencido(r) ? 'Vencido' : 'Pendiente')))
  const notaG = notaDe || ((r) => r?.nota || '')
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }) // vertical
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 14
  const brand = hexRgb(empresa?.color_primario)
  const dark = [Math.round(brand[0] * 0.8), Math.round(brand[1] * 0.8), Math.round(brand[2] * 0.8)]
  const logo = await cargarLogo(empresa?.logo_url)
  const esPagos = vista === 'pagos'

  // ---------- Encabezado ----------
  function encabezado() {
    const headH = 32
    doc.setFillColor(...brand); doc.rect(0, 0, W, headH, 'F')
    doc.setFillColor(...dark); doc.rect(0, headH - 2.5, W, 2.5, 'F')
    let hx = M
    if (logo) {
      const box = 20, by = (headH - box) / 2
      doc.setFillColor(255, 255, 255); doc.roundedRect(M, by, box, box, 3.5, 3.5, 'F')
      const pad = 2.6, maxW = box - pad * 2, maxH = box - pad * 2
      let iw = maxW, ih = maxW / logo.ratio
      if (ih > maxH) { ih = maxH; iw = maxH * logo.ratio }
      try { doc.addImage(logo.dataUrl, 'PNG', M + (box - iw) / 2, by + (box - ih) / 2, iw, ih) } catch {}
      hx = M + box + 6
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(255, 255, 255)
    doc.text(empresa?.nombre || 'Empresa', hx, 13)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
    const sub = [empresa?.nit ? `NIT: ${empresa.nit}` : '', [empresa?.direccion, empresa?.ciudad].filter(Boolean).join(', ')].filter(Boolean).join('  ·  ')
    if (sub) doc.text(sub, hx, 19)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
    doc.text(esPagos ? 'INFORME DE PAGOS' : 'INFORME DE COBROS', W - M, 13, { align: 'right' })
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    doc.text(ambito || '', W - M, 19, { align: 'right' })
    doc.text(new Date().toLocaleDateString('es-CO'), W - M, 24.5, { align: 'right' })
  }

  // ---------- Pie ----------
  function pie(pag, total) {
    doc.setFillColor(...brand); doc.rect(0, H - 10, W, 10, 'F')
    doc.setFillColor(163, 230, 53); doc.rect(0, H - 10, W, 1, 'F')
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(255, 255, 255)
    doc.text(`${empresa?.nombre || ''} · Generado por Movtek`, M, H - 3.8)
    doc.text(`Página ${pag} de ${total}`, W - M, H - 3.8, { align: 'right' })
  }

  // ---------- Columnas según la vista ----------
  const cols = esPagos ? [
    { h: 'Fecha', w: 22, get: (r) => r._a.fecha || '' },
    { h: 'Placa', w: 18, get: (r) => r.placa || '' },
    { h: 'Propietario', w: 40, get: (r) => nombreProp(r.propietario_id) },
    { h: 'Mes', w: 28, get: (r) => periodoLabel(r.periodo) },
    { h: 'Valor', w: 24, get: (r) => money(r._a.monto), right: true },
    { h: 'Método', w: 22, get: (r) => r._a.metodo || '' },
    { h: 'Nota', w: 0, get: (r) => r._a.nota || '' },
  ] : [
    { h: 'Mes', w: 23, get: (r) => periodoLabel(r.periodo) },
    { h: 'Placa', w: 17, get: (r) => r.placa || '' },
    { h: 'Propietario', w: 34, get: (r) => nombreProp(r.propietario_id) },
    { h: 'Monto', w: 19, get: (r) => money(r.monto), right: true },
    { h: 'Abonado', w: 19, get: (r) => money(r.abonado || 0), right: true },
    { h: 'Saldo', w: 19, get: (r) => money(saldoCobro(r)), right: true },
    { h: 'Estado', w: 23, get: (r) => estadoDe(r) },
    { h: 'Plazo', w: 20, get: (r) => r.plazo_hasta || '' },
    { h: 'Nota', w: 0, get: (r) => notaG(r) },
  ]
  // Reparte el ancho restante a la última columna (w:0).
  const usado = cols.reduce((s, c) => s + c.w, 0)
  const resto = (W - 2 * M) - usado
  cols.forEach((c) => { if (c.w === 0) c.w = Math.max(24, resto) })

  // Filas expandidas para "pagos" (una por abono en rango).
  let rows = filas
  if (esPagos) {
    rows = []
    for (const c of filas) for (const a of (c._pagItems || [])) rows.push({ ...c, _a: a })
    rows.sort((x, y) => (x._a.fecha || '').localeCompare(y._a.fecha || ''))
  }

  // ---------- Dibujo ----------
  encabezado()
  let y = 40

  // Tarjetas de resumen
  const tarjetas = esPagos
    ? [['Total recibido', money(resumen.enRango), brand]]
    : [['Pendiente', money(resumen.pend), [180, 83, 9]], ['Pagado', money(resumen.pagado), [22, 163, 74]], ['Vencidos', String(resumen.venc || 0), [220, 38, 38]]]
  const tw = (W - 2 * M - (tarjetas.length - 1) * 4) / tarjetas.length
  tarjetas.forEach((t, i) => {
    const x = M + i * (tw + 4)
    doc.setFillColor(255, 255, 255); doc.setDrawColor(228, 231, 238); doc.roundedRect(x, y, tw, 16, 2.5, 2.5, 'FD')
    doc.setFillColor(...t[2]); doc.roundedRect(x, y, 2.2, 16, 1.1, 1.1, 'F')
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120, 128, 145); doc.text(String(t[0]), x + 6, y + 6)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(28, 32, 45); doc.text(String(t[1]), x + 6, y + 12.5)
  })
  y += 22

  // Cabecera de tabla
  const rowH = 7.5
  function cabeceraTabla() {
    doc.setFillColor(...brand); doc.rect(M, y, W - 2 * M, rowH, 'F')
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(255, 255, 255)
    let x = M
    cols.forEach((c) => { doc.text(c.h, c.right ? x + c.w - 2 : x + 2, y + rowH - 2.3, c.right ? { align: 'right' } : undefined); x += c.w })
    y += rowH
  }
  cabeceraTabla()

  let pag = 1
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
  rows.forEach((r, i) => {
    if (y + rowH > H - 14) {
      pie(pag, 0); doc.addPage(); pag++; encabezado(); y = 40; cabeceraTabla(); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
    }
    if (i % 2 === 1) { doc.setFillColor(247, 248, 251); doc.rect(M, y, W - 2 * M, rowH, 'F') }
    doc.setTextColor(40, 44, 58)
    let x = M
    cols.forEach((c) => {
      const txt = doc.splitTextToSize(String(c.get(r) ?? ''), c.w - 4)[0] || ''
      doc.text(txt, c.right ? x + c.w - 2 : x + 2, y + rowH - 2.3, c.right ? { align: 'right' } : undefined)
      x += c.w
    })
    doc.setDrawColor(235, 237, 242); doc.line(M, y + rowH, W - M, y + rowH)
    y += rowH
  })

  // Total general
  const totalMonto = esPagos
    ? rows.reduce((s, r) => s + (Number(r._a.monto) || 0), 0)
    : filas.reduce((s, r) => s + (Number(r.monto) || 0), 0)
  if (y + 10 > H - 14) { pie(pag, 0); doc.addPage(); pag++; encabezado(); y = 40 }
  doc.setFillColor(...dark); doc.roundedRect(M, y + 1, W - 2 * M, 9, 2, 2, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(255, 255, 255)
  doc.text(esPagos ? `Total recibido (${rows.length} pago(s))` : `Total facturado (${filas.length} cobro(s))`, M + 4, y + 7)
  doc.text(money(totalMonto), W - M - 4, y + 7, { align: 'right' })

  // Numera las páginas (pie definitivo).
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) { doc.setPage(p); pie(p, total) }

  const nombre = `Informe_${esPagos ? 'Pagos' : 'Cobros'}_${(ambito || '').replace(/[^\w]+/g, '-')}.pdf`
  doc.save(nombre)
}
