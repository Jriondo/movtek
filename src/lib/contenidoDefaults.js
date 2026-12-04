// Textos por defecto de la página principal (landing).
// El editor "Contenido del sitio" los usa como punto de partida y la landing
// los muestra si el superadministrador todavía no ha guardado cambios.
// Así la página nunca queda en blanco.

export const DEF_HERO = {
  badge: 'Transporte especial · Colombia',
  titulo: 'El software que pone a rodar tu',
  destacado: 'empresa de transporte',
  subtitulo: 'FUEC electrónico, preoperacionales, flota, conductores y reportes en un solo lugar. Cada empresa con su propia marca y su propio acceso.',
  btn1: 'Entra a tu empresa',
  btn2: 'Ingresar a Movtek',
}

export const DEF_CONTACTO = {
  whatsapp: '573000000000',
  correo: 'contacto@movtek.co',
  telefono: '+57 (1) 600 0000',
  ciudad: 'Bogotá, Colombia',
  horario: 'Lun – Vie · 8:00 a. m. – 6:00 p. m.',
}

export const DEF_FUNCIONES = {
  titulo: 'Todo lo que tu operación necesita',
  subtitulo: 'Pensado para las empresas de transporte especial de pasajeros en Colombia.',
  items: [
    { ic: '📄', t: 'FUEC electrónico', d: 'Genera, imprime y verifica por QR el Formato Único de Extracto del Contrato en segundos.' },
    { ic: '✅', t: 'Preoperacionales', d: 'Inspección diaria del vehículo desde el móvil, con evidencias y reportes automáticos.' },
    { ic: '🚐', t: 'Flota y mantenimiento', d: 'Vehículos, propietarios y ficha de mantenimiento al día.' },
    { ic: '🛣️', t: 'Plan de rodamiento', d: 'Programa y controla el rodamiento de cada vehículo y cuándo le toca.' },
    { ic: '👥', t: 'Conductores y clientes', d: 'Base única de conductores, propietarios, transportadoras y clientes, sin duplicados.' },
    { ic: '📊', t: 'Reportes y cobros', d: 'Historial, reportes y control de cobros para tener el negocio bajo control.' },
    { ic: '📱', t: 'App instalable', d: 'Cada empresa con su marca: instálala en el celular como una app, sin tiendas.' },
  ],
}

export const DEF_PASOS = {
  titulo: 'Empezar es así de simple',
  items: [
    { t: 'Elige tu empresa', d: 'Busca tu empresa y entra a su plataforma con la marca y el dominio propios.' },
    { t: 'Ingresa con tu usuario', d: 'Administrador, operativo, propietario o conductor: cada quien ve lo suyo.' },
    { t: 'Opera desde el celular', d: 'FUEC, preoperacionales y flota al instante, en el computador o en el móvil.' },
  ],
}

export const DEF_CTA = {
  titulo: '¿Listo para digitalizar tu operación?',
  texto: 'Abre el directorio y toca el logo de tu empresa para ir a tu plataforma con tu marca. Lleva el FUEC, los preoperacionales y tu flota a un solo lugar.',
}

// ---- Valores por defecto para la PORTADA DE CADA EMPRESA ----
// Son solo el punto de partida: cada empresa los puede cambiar desde
// "Contenido del sitio" para que su página sea distinta a las demás.
export const DEF_FUNCIONES_EMP = {
  titulo: 'Nuestros servicios',
  subtitulo: 'Transporte especial de pasajeros con respaldo, seguridad y todo en regla.',
  items: [
    { ic: '🚌', t: 'Transporte especial', d: 'Traslado de personal, escolar, turístico y empresarial con vehículos habilitados.' },
    { ic: '✅', t: 'FUEC en regla', d: 'Contrato de transporte electrónico, verificable al instante por código QR.' },
    { ic: '🛡️', t: 'Seguridad primero', d: 'Preoperacionales diarios y conductores con documentos al día.' },
    { ic: '🔧', t: 'Flota al día', d: 'Mantenimiento y plan de rodamiento para que viajes tranquilo.' },
    { ic: '📍', t: 'Donde nos necesites', d: 'Rutas y cobertura según la operación de tu empresa.' },
    { ic: '💬', t: 'Atención personalizada', d: 'Te acompañamos antes, durante y después del servicio.' },
  ],
}

export const DEF_PASOS_EMP = {
  titulo: 'Cómo trabajamos',
  items: [
    { t: 'Cuéntanos qué necesitas', d: 'Origen, destino, fechas y número de pasajeros.' },
    { t: 'Confirmamos el servicio', d: 'Asignamos vehículo y conductor, con el FUEC en regla.' },
    { t: 'Viajas tranquilo', d: 'Transporte seguro, puntual y con todo al día.' },
  ],
}

// Devuelve b si a está vacío (para no mostrar textos en blanco).
export const pick = (a, b) => (a == null || String(a).trim() === '' ? b : a)
