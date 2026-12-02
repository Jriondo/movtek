import { getPropietario, nombrePropietario, TIPOS_DOC_VEHICULO } from './db'

const hexToRgb01 = (hex) => {
  const h = String(hex || '#1d4ed8').replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const fmt = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''
const bytesDe = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer())

// Genera y descarga TODA la hoja de vida en un solo PDF:
//  1) hoja principal (logo de la empresa + datos del vehículo + checklist de documentos)
//  2) cada documento vigente anexado (PDF o imagen).
export async function descargarHojaVidaPdf(empresa, vehiculo, docs) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const [br, bg, bb] = hexToRgb01(empresa?.color_primario)
  const brand = rgb(br, bg, bb)
  const gris = rgb(0.42, 0.45, 0.5)
  const linea = rgb(0.82, 0.84, 0.88)

  const page = pdf.addPage([612, 792])
  const W = 612, M = 40
  let y = 792 - M

  // Logo de la empresa
  let logoImg = null
  if (empresa?.logo_url) {
    try {
      const lb = await bytesDe(empresa.logo_url)
      try { logoImg = await pdf.embedPng(lb) } catch { logoImg = await pdf.embedJpg(lb) }
    } catch {}
  }
  // Banda de encabezado
  page.drawRectangle({ x: 0, y: y - 60, width: W, height: 72, color: brand })
  if (logoImg) {
    const d = logoImg.scaleToFit(70, 50)
    page.drawRectangle({ x: M, y: y - 52, width: d.width + 10, height: d.height + 10, color: rgb(1, 1, 1) })
    page.drawImage(logoImg, { x: M + 5, y: y - 47, width: d.width, height: d.height })
  }
  page.drawText(empresa?.nombre || 'Empresa', { x: M + 90, y: y - 10, size: 15, font: bold, color: rgb(1, 1, 1) })
  page.drawText('HOJA DE VIDA DEL VEHÍCULO', { x: M + 90, y: y - 30, size: 12, font: bold, color: rgb(1, 1, 1) })
  page.drawText(`Placa ${vehiculo?.placa || ''}`, { x: M + 90, y: y - 46, size: 10, font, color: rgb(0.92, 0.95, 1) })
  y -= 86

  // Datos del propietario
  let prop = null
  try { if (vehiculo?.propietario_id) prop = await getPropietario(vehiculo.propietario_id) } catch {}

  // Tabla de datos (dos columnas)
  const datos = [
    ['Placa', vehiculo?.placa], ['Modelo', vehiculo?.modelo],
    ['Marca', vehiculo?.marca], ['Línea', vehiculo?.linea],
    ['Clase', vehiculo?.clase], ['Capacidad', vehiculo?.capacidad],
    ['N° interno', vehiculo?.numero_interno], ['Color', vehiculo?.color],
    ['Chasis', vehiculo?.serie_chasis || vehiculo?.chasis], ['Motor', vehiculo?.motor || vehiculo?.registro_motor],
    ['Cilindraje', vehiculo?.cilindraje], ['Fecha matrícula', fmt(vehiculo?.fecha_matricula)],
    ['Lugar matrícula', [vehiculo?.ciudad_matricula, vehiculo?.depto_matricula].filter(Boolean).join(', ')], ['Servicio', vehiculo?.vehiculo_servicio],
    ['Propietario', prop ? nombrePropietario(prop) : ''], ['Identificación', prop?.documento],
  ]
  page.drawText('DATOS DEL VEHÍCULO', { x: M, y, size: 10, font: bold, color: brand }); y -= 6
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: brand, thickness: 1 }); y -= 16

  const colW = (W - 2 * M) / 2
  const rowH = 20
  for (let i = 0; i < datos.length; i += 2) {
    for (let c = 0; c < 2; c++) {
      const d = datos[i + c]; if (!d) continue
      const x = M + c * colW
      page.drawText(String(d[0]).toUpperCase(), { x, y, size: 7.5, font: bold, color: gris })
      page.drawText(String(d[1] || '—'), { x, y: y - 10, size: 10, font, color: rgb(0.1, 0.12, 0.16) })
      page.drawLine({ start: { x, y: y - 14 }, end: { x: x + colW - 16, y: y - 14 }, color: linea, thickness: 0.5 })
    }
    y -= rowH + 6
  }

  // Checklist de documentos
  y -= 6
  page.drawText('DOCUMENTOS', { x: M, y, size: 10, font: bold, color: brand }); y -= 6
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: brand, thickness: 1 }); y -= 16
  const vigentes = {}
  docs.filter((d) => d.vigente && d.estado === 'aprobado').forEach((d) => { vigentes[d.tipo] = d })
  // Cabecera de la mini-tabla
  page.drawText('NOMBRE DEL DOCUMENTO', { x: M, y, size: 8, font: bold, color: gris })
  page.drawText('SÍ', { x: W - M - 120, y, size: 8, font: bold, color: gris })
  page.drawText('VENCE', { x: W - M - 90, y, size: 8, font: bold, color: gris })
  y -= 4; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: linea, thickness: 0.5 }); y -= 14
  TIPOS_DOC_VEHICULO.forEach((t) => {
    const d = vigentes[t.tipo]
    page.drawText(t.label, { x: M, y, size: 10, font, color: rgb(0.1, 0.12, 0.16) })
    page.drawText(d ? 'SÍ' : 'NO', { x: W - M - 118, y, size: 10, font: bold, color: d ? rgb(0.09, 0.64, 0.29) : rgb(0.86, 0.15, 0.15) })
    page.drawText(d && d.vence ? fmt(d.vence) : '—', { x: W - M - 90, y, size: 9, font, color: gris })
    y -= 8; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: linea, thickness: 0.4 }); y -= 14
  })

  page.drawText(`Generado el ${new Date().toLocaleDateString('es-CO')} · Tecnología Movtek`, { x: M, y: 30, size: 8, font, color: gris })

  // 2) Anexar cada documento vigente (PDF o imagen)
  for (const t of TIPOS_DOC_VEHICULO) {
    const d = vigentes[t.tipo]; if (!d?.archivo_url) continue
    try {
      const data = await bytesDe(d.archivo_url)
      if (d.formato === 'img') {
        let img = null
        try { img = await pdf.embedJpg(data) } catch { img = await pdf.embedPng(data) }
        const pg = pdf.addPage([612, 792])
        pg.drawText(`${t.label} — ${vehiculo?.placa || ''}`, { x: 40, y: 760, size: 12, font: bold, color: brand })
        const dim = img.scaleToFit(532, 660)
        pg.drawImage(img, { x: (612 - dim.width) / 2, y: 720 - dim.height, width: dim.width, height: dim.height })
      } else {
        const src = await PDFDocument.load(data, { ignoreEncryption: true })
        const paginas = await pdf.copyPages(src, src.getPageIndices())
        paginas.forEach((p) => pdf.addPage(p))
      }
    } catch { /* si un archivo no se puede leer, se omite */ }
  }

  const out = await pdf.save()
  const blob = new Blob([out], { type: 'application/pdf' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `HojaVida_${(vehiculo?.placa || 'vehiculo').replace(/[^a-z0-9]/gi, '')}.pdf`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
