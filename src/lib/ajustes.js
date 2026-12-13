// ============================================================================
//  AJUSTES DE MOVTEK  —  INTERRUPTORES FÁCILES
// ----------------------------------------------------------------------------
//  Aquí puedes cambiar valores del sistema sin tocar el resto del código.
//  Después de cambiar un número, hay que volver a publicar (hacer "deploy").
// ============================================================================

// ─── GPS EN VIVO ────────────────────────────────────────────────────────────
//  Cada cuántos SEGUNDOS se actualiza la posición de los vehículos en el mapa
//  "En vivo".  Un número más PEQUEÑO = más tiempo real pero gasta más.
//  Un número más GRANDE = más económico pero el mapa se refresca más despacio.
//
//  Recomendado:
//    • Hasta ~100 conductores en vivo a la vez  ->  15  (tiempo real bonito)
//    • Cuando crezcas a varios cientos          ->  20 a 30 (más económico)
//
//  👉 CAMBIA SOLO ESTE NÚMERO:
export const GPS_SEGUNDOS = 15

// (No es necesario tocar nada de aquí hacia abajo)
// Mismo valor convertido a milisegundos, que es lo que usa el programa por dentro.
export const GPS_INTERVALO_MS = GPS_SEGUNDOS * 1000
