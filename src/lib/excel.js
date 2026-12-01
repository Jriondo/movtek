// Exporta datos a un archivo Excel REAL (.xlsx) usando SheetJS.
import * as XLSX from 'xlsx'

export function descargarExcel(nombreArchivo, columnas, filas, titulo = '') {
  // Encabezados + filas como matriz (AOA) para controlar el orden de columnas.
  const encabezados = columnas.map((c) => c.label)
  const cuerpo = filas.map((f) => columnas.map((c) => {
    const v = typeof c.get === 'function' ? c.get(f) : f[c.key]
    return v ?? ''
  }))
  const aoa = titulo ? [[titulo], encabezados, ...cuerpo] : [encabezados, ...cuerpo]

  const ws = XLSX.utils.aoa_to_sheet(aoa)
  // Ancho de columnas automático (según el contenido más largo).
  ws['!cols'] = columnas.map((c, i) => {
    const max = Math.max(String(c.label || '').length, ...cuerpo.map((r) => String(r[i] ?? '').length), 10)
    return { wch: Math.min(max + 2, 45) }
  })
  if (titulo) ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(columnas.length - 1, 0) } }]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Datos')
  const nombre = nombreArchivo.endsWith('.xlsx') ? nombreArchivo : `${nombreArchivo}.xlsx`
  XLSX.writeFile(wb, nombre)
}
