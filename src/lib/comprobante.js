// Genera un comprobante / recibo de pago (PDF) para un cobro.
const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const hoyTxt = () => new Date().toLocaleDateString('es-CO')

export async function descargarComprobanteCobro(empresa, c, propNombre = '') {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: [148, 210] }) // media carta vertical (A5)
  const W = doc.internal.pageSize.getWidth()
  const M = 14
  let y = M

  const line = (txt, { size = 10, bold = false, color = [17, 24, 39], align = 'left', gap = 1.8 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color)
    const parts = doc.splitTextToSize(String(txt == null ? '' : txt), W - 2 * M)
    parts.forEach((p) => { doc.text(p, align === 'center' ? W / 2 : align === 'right' ? W - M : M, y, { align }); y += size * 0.5 + gap })
  }
  const sep = () => { doc.setDrawColor(210); doc.line(M, y, W - M, y); y += 5 }

  // Encabezado
  line(empresa?.nombre || 'Empresa', { size: 14, bold: true, color: [15, 111, 222], align: 'center' })
  if (empresa?.nit) line(`NIT: ${empresa.nit}`, { size: 9, color: [110, 110, 110], align: 'center' })
  if (empresa?.direccion || empresa?.ciudad) line([empresa.direccion, empresa.ciudad].filter(Boolean).join(', '), { size: 9, color: [110, 110, 110], align: 'center' })
  y += 2
  line('COMPROBANTE DE PAGO', { size: 12, bold: true, align: 'center' })
  line(`N° ${(c.periodo || '')}-${(c.placa || '').replace(/\s/g, '')}`, { size: 9, color: [110, 110, 110], align: 'center' })
  y += 2; sep()

  const fila = (k, v) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(102, 112, 133); doc.text(k, M, y)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(17, 24, 39)
    const vv = doc.splitTextToSize(String(v == null ? '—' : v), W - 2 * M - 34)
    doc.text(vv, M + 34, y); y += Math.max(vv.length * 4.6, 6)
  }
  fila('Fecha de pago', c.fecha_pago || hoyTxt())
  fila('Propietario', propNombre || '—')
  fila('Vehículo', c.placa || '—')
  fila('Concepto', c.concepto || 'Mensualidad')
  fila('Periodo', c.periodo || '—')
  fila('Método', c.metodo || '—')
  if (c.nota) fila('Nota', c.nota)
  y += 2; sep()

  // Total
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(22, 163, 74)
  doc.text('TOTAL PAGADO', M, y); doc.text(money(c.monto), W - M, y, { align: 'right' }); y += 10

  sep()
  line('Estado: PAGADO', { size: 10, bold: true, color: [22, 163, 74] })
  y += 6
  line(`Generado el ${hoyTxt()} · Tecnología Movtek`, { size: 8, color: [150, 150, 150], align: 'center' })

  doc.save(`Comprobante_${(c.placa || '').replace(/[^a-z0-9]/gi, '')}_${c.periodo || ''}.pdf`)
}
