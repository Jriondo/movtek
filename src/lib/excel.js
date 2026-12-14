// Exporta datos a un archivo Excel REAL (.xlsx) con presentación profesional:
// banner con logo + título, encabezados con color de la empresa, bordes, cebra y ancho automático.
// Firma: descargarExcel(nombreArchivo, columnas, filas, titulo, opts)
//   columnas: [{ label, key?, get?(fila) }]
//   opts: { empresa }  (para logo, nombre y color de marca)

async function cargarLogo(url) {
  if (!url) return null
  try {
    const res = await fetch(url, { mode: 'cors' })
    if (!res.ok) return null
    const buffer = await res.arrayBuffer()
    const ct = (res.headers.get('content-type') || '').toLowerCase()
    const u = url.toLowerCase()
    const extension = ct.includes('png') || u.includes('.png') ? 'png'
      : ct.includes('gif') || u.includes('.gif') ? 'gif' : 'jpeg'
    // Dimensiones naturales para conservar la proporción del logo.
    let dim = null
    try { const bmp = await createImageBitmap(new Blob([buffer])); dim = { w: bmp.width, h: bmp.height }; bmp.close && bmp.close() } catch { /* sin dimensiones */ }
    return { buffer, extension, dim }
  } catch { return null }
}

export async function descargarExcel(nombreArchivo, columnas, filas, titulo = '', opts = {}) {
  // Si no hay datos, avisamos claramente (en vez de no hacer nada).
  if (!Array.isArray(filas) || filas.length === 0) {
    try { alert('No hay datos para descargar con el filtro actual.') } catch { /* noop */ }
    return
  }
  try {
    return await _generarExcel(nombreArchivo, columnas, filas, titulo, opts)
  } catch (e) {
    // Nunca fallar en silencio: si algo sale mal, se le informa al usuario.
    console.error('Error al generar el Excel:', e)
    try { alert('No se pudo generar el Excel. Intenta de nuevo. ' + (e?.message ? `(${e.message})` : '')) } catch { /* noop */ }
  }
}

async function _generarExcel(nombreArchivo, columnas, filas, titulo = '', opts = {}) {
  const ExcelJS = (await import('exceljs')).default
  const empresa = opts.empresa || null
  const brand = (empresa?.color_primario || '#16a34a').replace('#', '').toUpperCase().padStart(6, '0').slice(-6)
  const nCols = Math.max(columnas.length, 1)

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Movtek'
  wb.created = new Date()
  const ws = wb.addWorksheet('Datos', { views: [{ state: 'frozen', ySplit: 3 }] })

  const lastColLetter = ws.getColumn(nCols).letter
  const hoy = new Date().toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' })

  // --- Fila 1: TÍTULO (banner con color de marca) ---
  ws.mergeCells(`A1:${lastColLetter}1`)
  const c1 = ws.getCell('A1')
  c1.value = titulo || (empresa?.nombre ? `${empresa.nombre}` : 'Reporte')
  c1.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFFFFFFF' } }
  c1.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 }
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + brand } }
  ws.getRow(1).height = 30

  // --- Fila 2: SUBTÍTULO (empresa + fecha de generación) ---
  ws.mergeCells(`A2:${lastColLetter}2`)
  const c2 = ws.getCell('A2')
  const sub = [empresa?.razon_social || empresa?.nombre, empresa?.nit ? `NIT ${empresa.nit}` : '', `Generado: ${hoy}`].filter(Boolean).join('   ·   ')
  c2.value = sub
  c2.font = { name: 'Arial', size: 9, color: { argb: 'FFFFFFFF' } }
  c2.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 }
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + brand } }
  ws.getRow(2).height = 16

  // Logo flotante sobre la izquierda del banner (filas 1-2), conservando proporción.
  const logo = await cargarLogo(empresa?.logo_url)
  if (logo) {
    try {
      const imgId = wb.addImage({ buffer: logo.buffer, extension: logo.extension })
      const maxH = 42, maxW = 180
      let w = 150, h = 40
      if (logo.dim && logo.dim.w && logo.dim.h) {
        const ratio = logo.dim.w / logo.dim.h
        h = maxH; w = Math.round(maxH * ratio)
        if (w > maxW) { w = maxW; h = Math.round(maxW / ratio) }
      }
      ws.addImage(imgId, { tl: { col: 0.12, row: 0.12 }, ext: { width: w, height: h }, editAs: 'oneCell' })
    } catch { /* si falla la imagen, seguimos sin logo */ }
  }

  // Fila 3 vacía fina (separador visual).
  ws.getRow(3).height = 5

  // --- Fila 4: ENCABEZADOS ---
  const headerRow = ws.getRow(4)
  columnas.forEach((c, i) => {
    const cell = headerRow.getCell(i + 1)
    cell.value = c.label
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + brand } }
    cell.border = borde()
  })
  headerRow.height = 22

  // Mapa etiqueta -> letra de columna (para construir fórmulas que referencian otras columnas).
  const letras = {}
  columnas.forEach((c, i) => { letras[c.label] = ws.getColumn(i + 1).letter })

  // Convierte "HH:MM" en la fracción de día que Excel usa para las horas (0.5 = 12:00).
  const aHoraExcel = (txt) => {
    const m = String(txt || '').match(/(\d{1,2}):(\d{2})/)
    if (!m) return null
    return (Number(m[1]) * 60 + Number(m[2])) / 1440
  }

  // --- Datos ---
  filas.forEach((f, idx) => {
    const row = ws.getRow(5 + idx)
    const nFila = 5 + idx
    columnas.forEach((c, i) => {
      const cell = row.getCell(i + 1)
      const v = typeof c.get === 'function' ? c.get(f) : f[c.key]
      // Enlace opcional por celda (p. ej. "Ver recorrido" -> Google Maps). Si no hay URL,
      // la celda queda vacía (no se pone un enlace roto).
      const link = typeof c.link === 'function' ? c.link(f) : null
      // Fórmula opcional por celda (p. ej. Tiempo de recorrido = hora final - hora inicio).
      const formula = typeof c.formula === 'function' ? c.formula({ fila: f, r: nFila, L: letras }) : null
      if (c.formula) {
        cell.value = formula ? { formula } : ''
        if (c.numFmt) cell.numFmt = c.numFmt
        cell.font = { name: 'Arial', size: 9, color: { argb: 'FF111827' } }
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
        cell.border = borde()
        if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }
        return
      }
      if (c.hora) {
        const n = aHoraExcel(v)
        cell.value = n == null ? '' : n
        if (n != null) cell.numFmt = c.numFmt || 'hh:mm'
        cell.font = { name: 'Arial', size: 9, color: { argb: 'FF111827' } }
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
        cell.border = borde()
        if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }
        return
      }
      if (c.link) {
        cell.value = link ? { text: (v || 'Ver'), hyperlink: link } : ''
        cell.font = link
          ? { name: 'Arial', size: 9, color: { argb: 'FF2563EB' }, underline: true }
          : { name: 'Arial', size: 9, color: { argb: 'FF9CA3AF' } }
      } else {
        cell.value = v == null ? '' : v
        // Color opcional por celda (p. ej. Estado: rojo cancelado, verde realizado).
        const argb = typeof c.color === 'function' ? c.color(f) : null
        cell.font = argb
          ? { name: 'Arial', size: 9, bold: true, color: { argb } }
          : { name: 'Arial', size: 9, color: { argb: 'FF111827' } }
      }
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
      cell.border = borde()
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }
    })
  })

  // --- Ancho automático de columnas ---
  columnas.forEach((c, i) => {
    const textos = [String(c.label || ''), ...filas.map((f) => {
      const v = typeof c.get === 'function' ? c.get(f) : f[c.key]
      return v == null ? '' : String(v)
    })]
    const max = textos.reduce((m, t) => Math.max(m, t.length), 8)
    ws.getColumn(i + 1).width = Math.min(max + 3, 48)
  })

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const nombreFinal = nombreArchivo.endsWith('.xlsx') ? nombreArchivo : `${nombreArchivo}.xlsx`
  descargarBlob(blob, nombreFinal)
}

// Dispara la descarga de un archivo en el navegador, de forma robusta y con confirmación
// en pantalla (útil cuando el navegador descarga en silencio y parece que "no pasó nada").
export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* noop */ } }, 1500)
  try { alert(`✅ Se generó el archivo "${nombre}".\n\nSi no lo ves, revisa tu carpeta de DESCARGAS (o presiona Ctrl+J en el navegador).`) } catch { /* noop */ }
}

function borde() {
  const s = { style: 'thin', color: { argb: 'FFCBD5E1' } }
  return { top: s, left: s, bottom: s, right: s }
}
