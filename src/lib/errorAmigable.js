// Traduce los errores técnicos de la base de datos a un mensaje claro en español,
// señalando —cuando es posible— el CAMPO del formulario que causó el problema.
// Uso: setMsg(errorAmigable(e, form))

// Nombres amigables para campos conocidos (clave en BD -> lo que ve el usuario).
const ETIQUETAS = {
  // Fechas de vehículo / documentos
  fecha_matricula: 'Fecha de matrícula',
  soat_vencimiento: 'Vencimiento del SOAT',
  soat_vence: 'Vencimiento del SOAT',
  tecnomecanica_vencimiento: 'Vencimiento de la tecnomecánica',
  tecnomecanica_vence: 'Vencimiento de la tecnomecánica',
  tarjeta_operacion_vencimiento: 'Vencimiento de la tarjeta de operación',
  poliza_vencimiento: 'Vencimiento de la póliza',
  // Conductor
  licencia_vencimiento: 'Vencimiento de la licencia',
  licencia_vence: 'Vencimiento de la licencia',
  fecha_nacimiento: 'Fecha de nacimiento',
  fecha_ingreso: 'Fecha de ingreso',
  // FUEC / vigencias
  vigencia_inicio: 'Inicio de vigencia',
  vigencia_fin: 'Fin de vigencia',
  fecha_inicio: 'Fecha de inicio',
  fecha_fin: 'Fecha de fin',
}

// Convierte una clave tipo "revision_preventiva_vence" en "Revisión preventiva vence".
function humanizar(clave) {
  if (!clave) return 'uno de los campos'
  if (ETIQUETAS[clave]) return ETIQUETAS[clave]
  let t = String(clave).replace(/_/g, ' ').trim()
  t = t.replace(/\bvence\b/gi, 'vencimiento').replace(/\bvto\b/gi, 'vencimiento')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

// Busca en los datos del formulario qué campo tiene exactamente ese valor.
function campoPorValor(datos, valor) {
  if (!datos || valor == null) return ''
  const norm = (x) => String(x == null ? '' : x).trim()
  const objetivo = norm(valor)
  const sinSep = objetivo.replace(/[^0-9a-zA-Z]/g, '')
  for (const [k, v] of Object.entries(datos)) {
    if (v == null || typeof v === 'object') continue
    const sv = norm(v)
    if (sv && (sv === objetivo || sv.replace(/[^0-9a-zA-Z]/g, '') === sinSep)) return k
  }
  return ''
}

export function errorAmigable(error, datos = {}) {
  const msg = String(error?.message || error || '')
  const pre = 'No se pudo grabar. '

  // Valor problemático entre comillas (p. ej. date/time ... : "2027-23-01").
  const mVal = msg.match(/:\s*["“]([^"”]+)["”]\s*$/) || msg.match(/["“]([^"”]+)["”]/)
  const valor = mVal ? mVal[1] : ''

  // Columna mencionada por la BD (p. ej. null value in column "soat_vencimiento").
  const mCol = msg.match(/column ["“]([a-z0-9_]+)["”]/i)
  const colBD = mCol ? mCol[1] : ''

  // 1) Fechas inválidas (mes/día fuera de rango, o formato incorrecto).
  if (/date\/time field value out of range|invalid input syntax for type date|invalid input syntax for type timestamp/i.test(msg)) {
    const campo = colBD || campoPorValor(datos, valor)
    const donde = campo ? `en "${humanizar(campo)}"` : 'en una de las fechas'
    const cual = valor ? ` El valor "${valor}" no es válido.` : ''
    return `${pre}Revisa la fecha ${donde}: el mes debe ir de 01 a 12 y el día de 01 a 31 (revisa que no hayas invertido el día y el mes).${cual}`
  }

  // 2) Números inválidos.
  if (/invalid input syntax for type (numeric|integer|bigint|double)/i.test(msg)) {
    const campo = colBD || campoPorValor(datos, valor)
    const donde = campo ? `en "${humanizar(campo)}"` : 'en un campo numérico'
    const cual = valor ? ` El valor "${valor}" no es un número válido.` : ''
    return `${pre}Revisa el número ${donde}: debe contener solo cifras.${cual}`
  }

  // 3) Campo obligatorio vacío.
  if (/null value in column/i.test(msg) && colBD) {
    return `${pre}Falta completar "${humanizar(colBD)}". Es un dato obligatorio.`
  }

  // 4) Dato duplicado (índice único).
  if (/duplicate key|unique constraint|already exists/i.test(msg)) {
    const campo = colBD || (valor ? campoPorValor(datos, valor) : '')
    const donde = campo ? ` en "${humanizar(campo)}"` : ''
    const cual = valor ? ` ("${valor}")` : ''
    return `${pre}Ya existe un registro con ese dato${donde}${cual}. Verifica que no esté repetido.`
  }

  // 5) Texto demasiado largo.
  if (/value too long/i.test(msg)) {
    return `${pre}Uno de los campos tiene demasiados caracteres. Acórtalo e intenta de nuevo.`
  }

  // 6) Otros: mensaje original, por si ayuda.
  return `${pre}${msg}`
}
