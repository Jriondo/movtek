// Catálogos del módulo de Vehículos (servicio especial de pasajeros - Colombia).

// Modelos: de 1991 al año actual; pasada la mitad del año se incluye el siguiente.
export function modelosDisponibles() {
  const now = new Date()
  const y = now.getFullYear()
  const max = now.getMonth() >= 6 ? y + 1 : y // julio en adelante ⇒ incluye el próximo año
  const arr = []
  for (let m = max; m >= 1991; m--) arr.push(String(m))
  return arr
}

// Clases de vehículo del servicio especial de pasajeros.
export const CLASES = [
  'Automóvil', 'Campero', 'Camioneta', 'Microbús', 'Buseta', 'Busetón', 'Bus', 'Van', 'Minivan',
]

// Marcas y sus líneas (van de la mano). Lista amplia para transporte especial de
// pasajeros en Colombia (camionetas, vans, busetas, busetones y buses).
// Puedes elegir de la lista o escribir una línea/marca que no aparezca.
export const MARCAS_LINEAS = {
  Chevrolet: ['N300', 'N300 Move', 'N300 Pasajeros', 'N400', 'N400 Max', 'NPR', 'NPR Reward', 'NKR', 'NHR', 'NQR', 'NQR Reward', 'FRR', 'FVR', 'FTR', 'LV150', 'Spark', 'Spark GT', 'Aveo', 'Sail', 'Beat', 'Onix', 'Captiva', 'Tracker', 'Trailblazer', 'Tahoe', 'Suburban', 'Luv D-Max', 'D-Max', 'Colorado', 'Express'],
  Toyota: ['Hiace', 'Hiace Commuter', 'Coaster', 'Hilux', 'Prado', 'Fortuner', 'Land Cruiser', 'Corolla', 'Corolla Cross', 'Rush', 'Rav4', 'Yaris', 'Etios', 'Prado Sumo', 'Dyna', 'Urban Cruiser'],
  Nissan: ['Urvan', 'NV350', 'Civilian', 'Frontier', 'Navara', 'Patrol', 'Sentra', 'Versa', 'March', 'X-Trail', 'Kicks', 'Qashqai', 'Pathfinder'],
  Hyundai: ['H1', 'H100', 'H350', 'Grand Starex', 'Starex', 'County', 'New County', 'County Deluxe', 'Universe', 'Aero', 'HD65', 'HD72', 'HD78', 'Tucson', 'Santa Fe', 'Creta', 'Accent', 'i10', 'i20', 'Elantra', 'Porter'],
  Kia: ['Pregio', 'Besta', 'Combi', 'Carnival', 'Grand Carnival', 'Sedona', 'Sportage', 'Sorento', 'Picanto', 'Rio', 'Cerato', 'Soul', 'K2500', 'K2700', 'K3000', 'Bongo', 'Granbird', 'Cosmos'],
  Renault: ['Master', 'Trafic', 'Duster', 'Duster Oroch', 'Logan', 'Sandero', 'Stepway', 'Kangoo', 'Kwid', 'Captur', 'Koleos', 'Symbol', 'Alaskan'],
  'Mercedes-Benz': ['Sprinter', 'Sprinter 411', 'Sprinter 415', 'Sprinter 515', 'Sprinter 516', 'Vito', 'Viano', 'Vario', 'Vans', 'LO-812', 'LO-914', 'LO-915', 'OF-1115', 'OF-1116', 'OF-1219', 'OF-1418', 'OF-1721', 'OF-1722', 'OF-1724', 'OH-1318', 'OH-1420', 'OH-1518', 'OH-1621', 'OH-1626', 'Atego', 'Accelo'],
  Volkswagen: ['Crafter', 'Transporter', 'Kombi', 'Amarok', 'Gol', 'Saveiro', 'Voyage', '9.150', '9.160 OD', '15.190 OD', '17.210', '17.230 OD', '17.280 OD'],
  Ford: ['Transit', 'Econoline', 'E-350', 'Ranger', 'F-350', 'F-4000', 'Cargo', 'Explorer', 'Escape', 'Edge'],
  JAC: ['Sunray', 'Refine', 'M4', 'T6', 'T8', 'HFC', 'X200', 'N-Series', 'Serie 1040', 'Buses'],
  Foton: ['View', 'Toano', 'Aumark', 'Ollin', 'Transvan', 'Tunland', 'BJ6'],
  Changan: ['Van', 'Star', 'Star Truck', 'SC6', 'CS15', 'CS35', 'CS55', 'Alsvin', 'Honor'],
  Chery: ['Van H5', 'Tiggo', 'Tiggo 2', 'Tiggo 4', 'Tiggo 7', 'Arrizo', 'QQ'],
  Hino: ['Dutro', 'Serie 300', 'Serie 500', 'FC', 'FG', 'FC9J', 'GD', 'RK', 'AK'],
  Mitsubishi: ['L200', 'L300', 'Montero', 'Montero Sport', 'Outlander', 'Fuso', 'Canter', 'Rosa'],
  Isuzu: ['NPR', 'NKR', 'NQR', 'FRR', 'FVR', 'D-Max', 'ELF'],
  Iveco: ['Daily', 'Daily Minibus', 'Daily 70C', 'Daily 55C', 'Daily 50C', 'Daily 35S', 'Tector', 'Vertis'],
  Mazda: ['BT-50', 'CX-3', 'CX-30', 'CX-5', 'CX-9', 'Mazda 2', 'Mazda 3', 'Mazda 6'],
  Suzuki: ['APV', 'Carry', 'Eeco', 'Ertiga', 'Swift', 'Vitara', 'Grand Vitara', 'S-Cross', 'Jimny'],
  Honda: ['Odyssey', 'CR-V', 'HR-V', 'Pilot', 'Civic', 'City'],
  Peugeot: ['Boxer', 'Expert', 'Partner', 'Manager', '207', '208', '301', '2008', '3008', '5008'],
  Citroën: ['Jumper', 'Jumpy', 'Berlingo', 'C3', 'C4'],
  Fiat: ['Ducato', 'Scudo', 'Doblò', 'Fiorino', 'Uno', 'Mobi', 'Cronos', 'Strada'],
  DFSK: ['Van C35', 'Van C37', 'K01', 'K05', 'Glory', 'Mini Truck'],
  Dongfeng: ['Van', 'Mini Truck', 'Captain', 'Succe', 'Rich'],
  'Golden Dragon': ['Marcopolo', 'Buses', 'Van', 'XML'],
  Yutong: ['Buses', 'ZK6', 'ZK6120', 'ZK6100'],
  Higer: ['Buses', 'KLQ', 'H5', 'H6'],
  'King Long': ['Buses', 'XMQ', 'Van'],
  Agrale: ['MA', 'Buses'],
  Volvo: ['B7R', 'B8R', 'B290R', 'B420R', 'XC60', 'XC90'],
  Scania: ['K250', 'K310', 'K360', 'F250'],
  International: ['Buses', '4300', '7600', 'WorkStar'],
  GWM: ['Poer', 'Wingle', 'Haval H6', 'Haval Jolion', 'Tank'],
  Maxus: ['V80', 'V90', 'G10', 'T60', 'Deliver 9'],
  SsangYong: ['Istana', 'Korando', 'Rexton', 'Musso', 'Actyon'],
  BYD: ['T3', 'M3', 'Han', 'Yuan', 'Song', 'Dolphin'],
  Daihatsu: ['Delta', 'Hijet', 'Terios'],
  RAM: ['ProMaster', '700', '1200', '2500', '1500'],
  Jeep: ['Cherokee', 'Grand Cherokee', 'Compass', 'Renegade', 'Wrangler'],
  Otra: ['Otra'],
}
export const MARCAS = Object.keys(MARCAS_LINEAS)

export const COLORES = [
  'NA',
  // Blancos
  'BLANCO', 'BLANCO ARTICO - (A)', 'BLANCO CERAMICA', 'BLANCO DIAMANTE', 'BLANCO GALAXIA',
  'BLANCO GLACIAL (V)', 'BLANCO VERDE',
  'BLANCO LUNA', 'BLANCO METALICO', 'BLANCO NEVADO', 'BLANCO PERLA', 'BLANCO PURO SOLIDO',
  'BLANCO SOLIDO', 'BLANCO TITANIO', 'BLANCO VAINILLA', 'SUPER BLANCO',
  // Verdes
  'VERDE', 'VERDE AMAZONIA', 'VERDE BLANCO', 'VERDE MEDIO MICA', 'VERDE METROPOLITANO',
  // Otros colores base
  'NEGRO', 'GRIS', 'PLATA', 'AZUL', 'AZUL OSCURO', 'ROJO', 'VINOTINTO',
  'AMARILLO', 'BEIGE', 'DORADO', 'NARANJA', 'CAFE', 'GRIS PLATA', 'GRIS METALICO',
]

export const CARROCERIAS = [
  'CABINA UNO', 'CABINADO', 'CARPADO', 'CERRADA', 'DOBLE CABINA', 'DOBLE CABINA ESTACAS',
  'DOBLE CABINA FURGON', 'ESTACAS', 'FURGON', 'GRUA', 'HORMIGONER', 'LIMOSINA', 'NA',
  'PICK UP', 'PLANCHON', 'PLATON', 'REPARTO', 'SEDAN', 'STATION WAGON', 'TANQUE',
  'VAN', 'VOLCO', 'WAGON',
]

export const COMBUSTIBLES = [
  'Gasolina', 'Diésel', 'Gas natural vehicular (GNV)', 'GLP', 'Gasolina/Gas', 'Eléctrico', 'Híbrido',
]

export const PESO_UNIDADES = ['KILOGRAMO', 'TONELADA', 'GRAMO']

export const SERVICIO = ['PUBLICO', 'PARTICULAR', 'OFICIAL']

// Aseguradoras registradas en Colombia (SOAT y pólizas RCC/RCE).
export const ASEGURADORAS = [
  'Sura', 'Seguros del Estado', 'Mapfre', 'AXA Colpatria', 'La Previsora', 'Seguros Mundial',
  'Allianz', 'Liberty Seguros', 'La Equidad', 'Seguros Bolívar', 'HDI Seguros', 'Seguros Solidaria',
  'Positiva', 'Zurich', 'SBS Seguros', 'Berkley', 'Mundial de Seguros',
].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))

// ============================================================================
// CATÁLOGO PROPIO (lo que el administrador agrega): se MEZCLA con el de arriba.
// `extra` tiene la forma { clases:[], marcas:[], lineas:{ "Marca": [lineas] } }.
// Estas funciones devuelven el base + lo propio, sin duplicados.
// ============================================================================

// Normaliza para comparar: mayúsculas, sin acentos, sin espacios/guiones.
const normOpt = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '')
// Quita duplicados conservando el primero (base), comparando normalizado.
const dedupOpt = (arr) => {
  const vistos = new Set(); const out = []
  for (const v of arr) { const k = normOpt(v); if (k && !vistos.has(k)) { vistos.add(k); out.push(v) } }
  return out
}

// Compacta un nombre de LÍNEA: en MAYÚSCULA, sin espacios ni barras/guiones.
// Ej. "OF-917" -> "OF917", "N300 Move" -> "N300MOVE".
export const compactarLinea = (s) => String(s || '').toUpperCase().replace(/[\s/\\-]+/g, '')

// Clases = base + propias del administrador.
export function clasesCon(extra) {
  return dedupOpt([...CLASES, ...((extra && Array.isArray(extra.clases)) ? extra.clases : [])])
}

// Marcas = base + propias del administrador.
export function marcasCon(extra) {
  return dedupOpt([...MARCAS, ...((extra && Array.isArray(extra.marcas)) ? extra.marcas : [])])
}

// Líneas de una marca = base (coincidencia por nombre, sin importar mayúsculas)
// + líneas propias que el administrador haya agregado para esa marca.
export function lineasDe(marca, extra) {
  const target = normOpt(marca)
  if (!target) return []
  // Base: igual que siempre (exacto o por mayúsculas), sin coincidencia por prefijo.
  const baseKey = MARCAS_LINEAS[marca] ? marca : Object.keys(MARCAS_LINEAS).find((k) => k.toUpperCase() === String(marca || '').toUpperCase())
  const base = (baseKey && MARCAS_LINEAS[baseKey]) || []
  // Propias: busca la marca en el catálogo del administrador por nombre normalizado.
  let propias = []
  if (extra && extra.lineas && typeof extra.lineas === 'object') {
    const mk = Object.keys(extra.lineas).find((k) => normOpt(k) === target)
    if (mk && Array.isArray(extra.lineas[mk])) propias = extra.lineas[mk]
  }
  // Se muestran SIEMPRE compactas (sin espacios ni guiones): OF-1721 -> OF1721.
  return dedupOpt([...base, ...propias].map(compactarLinea))
}
