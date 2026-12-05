// ============================================================
//  MAYÚSCULAS automáticas en los campos de texto de los formularios.
//
//  Solo se vuelven MAYÚSCULA los campos listados aquí (nombres,
//  compañía, dirección, códigos técnicos, etc.). NO se tocan:
//  correos, celulares, documentos, números, fechas, ni los menús
//  desplegables / estados (esos guardan valores fijos como 'activo').
//
//  Se usa dentro del `set` de cada formulario:
//    const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: aMayus(campo, valor) }))
// ============================================================

const CAMPOS_MAYUS = new Set([
  // Nombres y razón social
  'nombres', 'segundo_nombre', 'apellidos', 'segundo_apellido',
  'compania', 'razon_social', 'nombre_comercial', 'nombre_empresa',
  'nombre', 'nombre_responsable', 'representante', 'representante_legal',
  // Dirección (texto libre)
  'direccion', 'complemento', 'barrio',
  // Códigos / datos técnicos
  'licencia_numero', 'registro_motor', 'serie_chasis', 'tarjeta_operacion',
  'numero_interno',
  // Nota: 'marca' y 'linea' NO van aquí: su catálogo está en may/min y
  // se muestran en MAYÚSCULA solo visualmente (CSS), para no romper la
  // búsqueda de líneas por marca.
  // Contrato
  'objeto_contrato',
])

export function aMayus(campo, valor) {
  if (typeof valor !== 'string') return valor
  return CAMPOS_MAYUS.has(campo) ? valor.toUpperCase() : valor
}
