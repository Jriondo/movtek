import { supabase, isSupabaseConfigured } from './supabase'
import { catalogoDestinos, AREAS_METROPOLITANAS, claveCiudad, nombrePreferidoCiudad } from './colombia'
import { normalizarPreguntas } from './preoperacional'
import { subirFirma, subirLogo, esDataUrl } from './storage'
import { descargarExcel } from './excel'

// Capa de datos de Movtek (multiempresa).
// Con Supabase usa la base real; sin conectar, modo demo en el navegador.

const LS_KEY = 'movtek_clientes'
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

// Convierte strings vacíos a null (Postgres rechaza '' en columnas date/numeric).
const nulls = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' ? null : v]))

function lsAll() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]') } catch { return [] } }
function lsSave(rows) { try { localStorage.setItem(LS_KEY, JSON.stringify(rows)) } catch {} }

// ---------------- EMPRESAS (Movtek es la maestra; cada empresa con su marca y link) ----------------
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

// Orden alfabético en español: tolera acentos/mayúsculas y ordena números de forma
// natural (Móvil 2 antes que Móvil 10). Se usa para que TODOS los listados salgan en orden.
const cmpAlfa = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'es', { sensitivity: 'base', numeric: true })
const ordenarPor = (arr, fn) => Array.isArray(arr) ? [...arr].sort((a, b) => cmpAlfa(fn(a), fn(b))) : arr

// Empresa maestra por defecto (Movtek). El super-administrador crea las demás.
const MOVTEK_MASTER = {
  id: 'movtek', nombre: 'Movtek', slug: 'movtek', es_maestra: true,
  color_primario: '#1d4ed8', color_acento: '#f97316',
  razon_social: 'MOVTEK', nit: '', direccion: '', ciudad: '', telefonos: '', email: '', resolucion: '',
  logo_url: '', iso_url: '',
}

const LS_KEY_E = 'movtek_empresas'
function lsAllE() { try { const v = JSON.parse(localStorage.getItem(LS_KEY_E) || 'null'); return v && v.length ? v : [MOVTEK_MASTER] } catch { return [MOVTEK_MASTER] } }
function lsSaveE(rows) { try { localStorage.setItem(LS_KEY_E, JSON.stringify(rows)) } catch {} }

export async function listEmpresas() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('empresas').select('*').order('nombre')
    if (error) throw error
    const vistos = new Set()
    const unicas = (data || []).filter((e) => (vistos.has(e.nombre) ? false : vistos.add(e.nombre)))
    // Movtek (plataforma maestra) siempre va primero, aunque no exista como fila en la BD.
    const tieneMaestra = unicas.some((e) => e.es_maestra || e.id === 'movtek' || (e.nombre || '').toLowerCase() === 'movtek')
    return tieneMaestra ? unicas : [MOVTEK_MASTER, ...unicas]
  }
  return lsAllE()
}

// Directorio público de empresas (movtek.co SIN sesión): solo datos de marca.
// Usa una función pública (no depende de RLS); si aún no existe, cae al select directo.
export async function listEmpresasPublicas() {
  const esMaestra = (e) => !!(e && (e.es_maestra || e.id === 'movtek' || (e.nombre || '').toLowerCase() === 'movtek'))
  if (!isSupabaseConfigured) {
    return lsAllE().filter((e) => e.slug && !esMaestra(e))
  }
  // 1) Función pública recomendada (SECURITY DEFINER): siempre funciona para anónimos.
  try {
    const { data, error } = await supabase.rpc('empresas_directorio')
    if (!error && Array.isArray(data)) return data
  } catch { /* la función aún no está creada: probamos leer la tabla */ }
  // 2) Respaldo: lectura directa (requiere la política pública de SELECT).
  try {
    const { data } = await supabase.from('empresas')
      .select('id,nombre,slug,logo_url,color_primario').order('nombre')
    return (data || []).filter((e) => e.slug && !esMaestra(e))
  } catch { return [] }
}

// La empresa maestra (Movtek) dentro de una lista de empresas.
export function empresaMaestra(list = []) {
  return list.find((e) => e.es_maestra || e.id === 'movtek' || (e.nombre || '').toLowerCase() === 'movtek') || MOVTEK_MASTER
}

// ------- Historial de cambios (auditoría) -------
// Quién está haciendo los cambios (lo fija la app al iniciar sesión / cambiar de empresa).
let _actor = { usuario: '', empresaId: null }
export function setActorHistorial(a) { _actor = { usuario: a?.usuario || '', empresaId: a?.empresaId ?? null } }

const LS_KEY_H = 'movtek_historial'
// Registra un cambio (crear / editar / eliminar). No bloquea el guardado si falla.
export function registrarCambio({ accion, entidad, descripcion = '', empresa_id }) {
  const row = {
    accion, entidad, descripcion,
    empresa_id: (empresa_id ?? _actor.empresaId) || null,
    usuario: _actor.usuario || 'sistema',
    created_at: new Date().toISOString(),
  }
  try {
    if (isSupabaseConfigured) { supabase.from('historial').insert(row).then(() => {}, () => {}); return }
    const all = JSON.parse(localStorage.getItem(LS_KEY_H) || '[]')
    all.unshift({ id: newId(), ...row })
    localStorage.setItem(LS_KEY_H, JSON.stringify(all.slice(0, 5000)))
  } catch {}
}

// Lista el historial, opcionalmente por empresa y rango de fechas (ISO yyyy-mm-dd).
export async function listHistorial({ empresaId = null, desde = '', hasta = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('historial').select('*').order('created_at', { ascending: false }).limit(5000)
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (desde) q = q.gte('created_at', desde)
    if (hasta) q = q.lte('created_at', hasta + 'T23:59:59')
    const { data, error } = await q
    if (error) throw error
    return data || []
  }
  let rows = []
  try { rows = JSON.parse(localStorage.getItem(LS_KEY_H) || '[]') } catch {}
  if (empresaId) rows = rows.filter((r) => String(r.empresa_id) === String(empresaId))
  if (desde) rows = rows.filter((r) => r.created_at >= desde)
  if (hasta) rows = rows.filter((r) => r.created_at <= hasta + 'T23:59:59')
  return rows
}

// Vacía el historial de un rango de fechas (o todo si no se pasan fechas).
// Solo el superadministrador puede hacerlo (lo controla la seguridad de la base).
export async function vaciarHistorial({ empresaId = null, desde = '', hasta = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('historial').delete()
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (desde) q = q.gte('created_at', desde)
    if (hasta) q = q.lte('created_at', hasta + 'T23:59:59')
    if (!desde && !hasta) q = q.not('id', 'is', null) // "todo": filtro que siempre aplica
    const { error } = await q
    if (error) throw error
    return
  }
  let rows = []
  try { rows = JSON.parse(localStorage.getItem(LS_KEY_H) || '[]') } catch {}
  const queda = rows.filter((r) => {
    if (empresaId && String(r.empresa_id) !== String(empresaId)) return true
    if (desde && r.created_at < desde) return true
    if (hasta && r.created_at > hasta + 'T23:59:59') return true
    return false // dentro del rango -> se elimina
  })
  try { localStorage.setItem(LS_KEY_H, JSON.stringify(queda)) } catch {}
}

export async function getEmpresa(id) {
  if (!id) return null
  const list = await listEmpresas()
  return list.find((e) => String(e.id) === String(id)) || null
}

// Busca la empresa por su link (slug) — para la página de acceso de cada empresa.
// Importante: usa la MISMA regla que EmpresaContext (slug guardado O slugify(nombre)),
// porque hay empresas sin la columna 'slug' llenada y su link igual es /e/<slugify(nombre)>.
export async function getEmpresaPorSlug(slug) {
  const s = slugify(slug)
  if (!s) return null
  const coincide = (e) => slugify(e.slug || '') === s || slugify(e.nombre || '') === s
  if (isSupabaseConfigured) {
    // 1) por columna slug (lo normal y rápido)
    const { data } = await supabase.from('empresas').select('*').eq('slug', s).limit(1)
    if (data && data[0]) return data[0]
    // 2) respaldo: alguna empresa cuyo nombre normalizado coincida (slug vacío en BD)
    const { data: todas } = await supabase.from('empresas').select('*')
    return (todas || []).find(coincide) || null
  }
  return lsAllE().find(coincide) || null
}

export async function saveEmpresa(data) {
  const payload = { ...data }
  delete payload.iso_url // el sello ISO es automático; no se guarda por empresa
  if (!payload.slug && payload.nombre) payload.slug = slugify(payload.nombre)
  if (payload.slug) payload.slug = slugify(payload.slug)
  const esNuevo = !(payload.id && payload.id !== 'movtek')
  // Red de seguridad: nunca crear una empresa sin nombre (p. ej. al guardar algo
  // mientras se está en "Movtek", la plataforma maestra, que no es una empresa real).
  if (esNuevo && !payload.nombre) throw new Error('Elige primero una empresa real (Movtek no es una empresa).')
  let res
  if (isSupabaseConfigured) {
    // El logo se guarda en Storage (no en la base) para no llenarla: solo queda la URL.
    if (esDataUrl(payload.logo_url)) payload.logo_url = await subirLogo(payload.logo_url, payload.slug || payload.id)
    // Si una columna opcional (p. ej. firma_url) aún no existe en la BD, se reintenta sin ella.
    const guardar = async (p) => {
      if (p.id && p.id !== 'movtek') {
        const { id, created_at, es_maestra, ...rest } = p
        return supabase.from('empresas').update(nulls(rest)).eq('id', id).select().single()
      }
      const { id, es_maestra, ...rest } = p
      return supabase.from('empresas').insert(nulls(rest)).select().single()
    }
    let { data: d, error } = await guardar(payload)
    if (error && /column|schema cache/i.test(error.message || '')) {
      const m = (error.message || '').match(/'([a-z_]+)' column/i)
      const col = m ? m[1] : 'firma_url'
      const { [col]: _omit, ...sinCol } = payload
      ;({ data: d, error } = await guardar(sinCol))
    }
    if (error) throw error
    res = d
  } else {
    const rows = lsAllE()
    if (payload.id && payload.id !== 'movtek') {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.push(payload); res = payload }
    lsSaveE(rows); res = res || payload
  }
  registrarCambio({ accion: esNuevo ? 'crear' : 'editar', entidad: 'Empresa', descripcion: res.nombre || '', empresa_id: res.id })
  return res
}

// --- Logos del sistema (ISO, Ministerio de Transporte, Vigilado SuperTransporte) ---
// Globales para toda la plataforma; solo el administrador los cambia. Si no hay
// personalizados, el FUEC usa los que vienen por defecto en la app.
const LS_KEY_SIS = 'movtek_logos_sistema'
export async function getLogosSistema() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('ajustes').select('*').eq('id', 1).limit(1)
    if (error) return {}
    return (data && data[0]) || {}
  }
  try { return JSON.parse(localStorage.getItem(LS_KEY_SIS) || '{}') } catch { return {} }
}
export async function saveLogosSistema(data) {
  const payload = { id: 1, ...data }
  if (isSupabaseConfigured) {
    const { data: d, error } = await supabase.from('ajustes').upsert(payload).select().single()
    if (error) throw error
    return d
  }
  try { localStorage.setItem(LS_KEY_SIS, JSON.stringify(payload)) } catch {}
  return payload
}

// --- Catálogo propio de vehículos (clases / marcas / líneas que agrega el admin) ---
// Es GLOBAL para toda la plataforma. Se guarda en la columna ajustes.catalogo_veh (JSON).
// Si esa columna aún no existe (no se ha corrido el SQL), funciona igual guardando en
// este dispositivo (localStorage) como respaldo; al correr el SQL queda compartido para todos.
const LS_KEY_CAT = 'movtek_catalogo_veh'
function normCatVeh(c) {
  const arr = (x) => Array.isArray(x) ? x.map((s) => String(s || '').trim()).filter(Boolean) : []
  const obj = (x) => { const o = {}; if (x && typeof x === 'object') for (const k of Object.keys(x)) { const v = arr(x[k]); if (v.length) o[k] = v } return o }
  // Líneas propias POR EMPRESA (las que el admin eligió NO compartir con todas):
  // { [empresaId]: { lineas: { marca: [..] } } }
  const porEmp = {}
  if (c?.porEmpresa && typeof c.porEmpresa === 'object') {
    for (const id of Object.keys(c.porEmpresa)) {
      const ln = obj(c.porEmpresa[id]?.lineas)
      if (Object.keys(ln).length) porEmp[id] = { lineas: ln }
    }
  }
  return { clases: arr(c?.clases), marcas: arr(c?.marcas), lineas: obj(c?.lineas), porEmpresa: porEmp }
}

// Une dos mapas de líneas { marca: [..] } sin repetir (ignora mayúsculas/acentos/signos).
const _normMk = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '')
export function mezclarLineasVeh(base = {}, extra = {}) {
  const out = {}
  for (const k of Object.keys(base || {})) out[k] = [...(base[k] || [])]
  for (const k of Object.keys(extra || {})) {
    const ex = Object.keys(out).find((x) => _normMk(x) === _normMk(k)) || k
    const vistos = new Set((out[ex] || []).map(_normMk))
    out[ex] = [...(out[ex] || [])]
    for (const v of (extra[k] || [])) if (!vistos.has(_normMk(v))) { out[ex].push(v); vistos.add(_normMk(v)) }
  }
  return out
}
export async function getCatalogoVeh() {
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.from('ajustes').select('catalogo_veh').eq('id', 1).limit(1)
      if (!error && data && data[0] && data[0].catalogo_veh) return normCatVeh(data[0].catalogo_veh)
    } catch {}
  }
  try { return normCatVeh(JSON.parse(localStorage.getItem(LS_KEY_CAT) || '{}')) } catch { return normCatVeh({}) }
}

// Catálogo EFECTIVO para una empresa: líneas globales + las propias de esa empresa.
// El formulario de vehículos usa esto para ofrecer marca/línea.
export async function getCatalogoVehEmpresa(empresaId) {
  const raw = await getCatalogoVeh()
  const extra = empresaId && raw.porEmpresa && raw.porEmpresa[empresaId]?.lineas
  if (!extra) return raw
  return { ...raw, lineas: mezclarLineasVeh(raw.lineas, extra) }
}
export async function saveCatalogoVeh(cat) {
  const limpio = normCatVeh(cat)
  // Respaldo local SIEMPRE: así funciona aunque no exista la columna todavía.
  try { localStorage.setItem(LS_KEY_CAT, JSON.stringify(limpio)) } catch {}
  if (isSupabaseConfigured) {
    try {
      // upsert sobre la fila única (id=1); solo toca catalogo_veh, no borra los logos.
      const { error } = await supabase.from('ajustes').upsert({ id: 1, catalogo_veh: limpio })
      if (error) throw error
      return { ok: true, nube: true }
    } catch {
      // La columna catalogo_veh probablemente aún no existe: queda solo local.
      return { ok: true, nube: false }
    }
  }
  return { ok: true, nube: false }
}

// --- Notas de los vencimientos de documentos (módulo de mantenimiento) ---
// Cuando mantenimiento marca que un documento "se actualizó" o "se aplazó" (con motivo),
// se guarda en la tabla propia mantenimiento_venc_notas, AISLADA POR EMPRESA (misma RLS que
// mantenimiento_plan: la ve/edita el admin y quien pertenece a la empresa, incluido el rol
// de mantenimiento). Si la tabla aún no existe, queda local (en ese dispositivo) de respaldo.
// En memoria se maneja como mapa: { "<vehiculoId>:<campo>": { estado, motivo, fecha, por, fechaDoc } }
const LS_KEY_VENC_NOTAS = 'movtek_mant_venc_notas_'
export async function getMantVencNotas(empresaId) {
  if (isSupabaseConfigured && empresaId) {
    try {
      const { data, error } = await supabase.from('mantenimiento_venc_notas').select('*').eq('empresa_id', empresaId)
      if (!error && Array.isArray(data)) {
        const map = {}
        for (const r of data) map[`${r.vehiculo_id}:${r.campo}`] = { estado: r.estado, motivo: r.motivo || '', fecha: r.fecha || '', por: r.por || '', fechaDoc: r.fecha_doc || '' }
        try { localStorage.setItem(LS_KEY_VENC_NOTAS + empresaId, JSON.stringify(map)) } catch {}
        return map
      }
    } catch {}
  }
  try { return JSON.parse(localStorage.getItem(LS_KEY_VENC_NOTAS + (empresaId || '')) || '{}') } catch { return {} }
}
export async function saveMantVencNota({ empresaId, vehiculoId, campo, estado, motivo, por, fechaDoc }) {
  const key = `${vehiculoId}:${campo}`
  const actual = await getMantVencNotas(empresaId)
  const next = { ...(actual || {}) }
  if (estado) next[key] = { estado, motivo: motivo || '', fecha: fechaLocalISO(), por: por || '', fechaDoc: fechaDoc || '' }
  else delete next[key]
  try { localStorage.setItem(LS_KEY_VENC_NOTAS + (empresaId || ''), JSON.stringify(next)) } catch {}
  if (isSupabaseConfigured && empresaId) {
    try {
      if (estado) {
        const row = { empresa_id: empresaId, vehiculo_id: vehiculoId, campo, estado, motivo: motivo || '', por: por || '', fecha: fechaLocalISO(), fecha_doc: fechaDoc || null }
        const { error } = await supabase.from('mantenimiento_venc_notas').upsert(row, { onConflict: 'empresa_id,vehiculo_id,campo' })
        if (error) throw error
      } else {
        const { error } = await supabase.from('mantenimiento_venc_notas').delete().eq('empresa_id', empresaId).eq('vehiculo_id', vehiculoId).eq('campo', campo)
        if (error) throw error
      }
      return { ok: true, nube: true, notas: next }
    } catch { return { ok: true, nube: false, notas: next } }
  }
  return { ok: true, nube: false, notas: next }
}

export async function deleteEmpresa(id) {
  if (id === 'movtek') return
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('empresas').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveE(lsAllE().filter((r) => String(r.id) !== String(id)))
}

// ============================================================
//  FACTURACIÓN DE MOVTEK (pagos de las empresas a la plataforma)
//  Solo el superadministrador (rol 'admin') ve/edita esto; la
//  seguridad de la base (RLS mv_es_admin) lo garantiza.
// ============================================================
const LS_KEY_PAGOS = 'movtek_pagos_plataforma'
function lsPagos() { try { return JSON.parse(localStorage.getItem(LS_KEY_PAGOS) || '[]') } catch { return [] } }
function lsSavePagos(rows) { try { localStorage.setItem(LS_KEY_PAGOS, JSON.stringify(rows)) } catch {} }

// Guarda el valor mensual / fecha de inicio / activo de una empresa (sin tocar lo demás).
export async function setPlataformaEmpresa(empresaId, { valor, desde, activa } = {}) {
  const patch = {}
  if (valor !== undefined) patch.plataforma_valor = (valor === '' || valor == null) ? null : Number(valor)
  if (desde !== undefined) patch.plataforma_desde = desde || null
  if (activa !== undefined) patch.plataforma_activa = !!activa
  if (!Object.keys(patch).length) return
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('empresas').update(patch).eq('id', empresaId)
    if (error) throw error
    return
  }
  const rows = lsAllE()
  const i = rows.findIndex((r) => String(r.id) === String(empresaId))
  if (i >= 0) { rows[i] = { ...rows[i], ...patch }; lsSaveE(rows) }
}

// Trae todos los pagos de plataforma registrados (pagados / con nota).
export async function listPagosPlataforma() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('pagos_plataforma').select('*')
    if (error) throw error
    return data || []
  }
  return lsPagos()
}

// Marca (o actualiza) el pago de un mes de una empresa.
export async function marcarPagoPlataforma({ empresaId, periodo, monto = null, fecha_pago = null, nota = '', estado = 'pagado' }) {
  const fila = {
    empresa_id: empresaId, periodo,
    monto: (monto === '' || monto == null) ? null : Number(monto),
    estado, fecha_pago: fecha_pago || null, nota: nota || null,
  }
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('pagos_plataforma')
      .upsert(fila, { onConflict: 'empresa_id,periodo' }).select().single()
    if (error) throw error
    return data
  }
  const rows = lsPagos()
  const i = rows.findIndex((r) => String(r.empresa_id) === String(empresaId) && r.periodo === periodo)
  if (i >= 0) rows[i] = { ...rows[i], ...fila }
  else rows.push({ id: newId(), created_at: new Date().toISOString(), ...fila })
  lsSavePagos(rows)
  return fila
}

// Quita el registro de un mes (vuelve a quedar PENDIENTE).
export async function quitarPagoPlataforma({ empresaId, periodo }) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('pagos_plataforma').delete()
      .eq('empresa_id', empresaId).eq('periodo', periodo)
    if (error) throw error
    return
  }
  lsSavePagos(lsPagos().filter((r) => !(String(r.empresa_id) === String(empresaId) && r.periodo === periodo)))
}

// ---------------- CLIENTES MAESTROS ----------------
function seedDemo() {
  if (lsAll().length) return
  lsSave([
    {
      id: 'seed2', empresa_id: 'e1', tipo_persona: 'juridica', compania: 'Comercial Andina S.A.',
      tipo_identificacion: 'RUC', documento: '1790012345001', nombres: '', apellidos: '',
      telefono_oficina: '04 2567890', celular: '0998765432', estado: 'activo',
      contrato_maestro_nro: '0002',
      nombre_responsable: 'Carlos Vera', doc_responsable: '0912345678', telefono_responsable: '0987654321',
      tipo_direccion: 'catastral', direccion: 'Av. 9 de Octubre 12 # 34 - 56, Edif. Central',
    },
    {
      id: 'seed1', empresa_id: 'e1', tipo_persona: 'natural', compania: '',
      tipo_identificacion: 'Cédula', documento: '1712345678', nombres: 'María', apellidos: 'Zambrano',
      telefono_casa: '04 2234455', celular: '0991112233', estado: 'activo',
      contrato_maestro_nro: '0001',
      tipo_direccion: 'tradicional', direccion: 'Cdla. Los Ceibos, calle 3ra y Av. del Bombero',
    },
    {
      id: 'seed3', empresa_id: 'e2', tipo_persona: 'juridica', compania: 'Distribuidora del Valle',
      tipo_identificacion: 'RUC', documento: '0991234567001', celular: '0987000111', estado: 'activo',
      contrato_maestro_nro: '0001',
      tipo_direccion: 'tradicional', direccion: 'Parque Industrial, nave 14',
    },
  ])
}

export async function listClientes({ empresaId = null, documento = '', nombre = '', estado = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('clientes_maestros').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (documento) q = q.ilike('documento', `%${documento}%`)
    if (estado) q = q.eq('estado', estado)
    if (nombre) q = q.or(`nombres.ilike.%${nombre}%,apellidos.ilike.%${nombre}%,compania.ilike.%${nombre}%`)
    const { data, error } = await q
    if (error) throw error
    return ordenarPor(data, nombreMostrar)
  }
  seedDemo()
  let rows = lsAll()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (documento) rows = rows.filter((r) => (r.documento || '').toLowerCase().includes(documento.toLowerCase()))
  if (estado) rows = rows.filter((r) => (r.estado || 'activo') === estado)
  if (nombre) {
    const n = nombre.toLowerCase()
    rows = rows.filter((r) => `${r.nombres || ''} ${r.apellidos || ''} ${r.compania || ''}`.toLowerCase().includes(n))
  }
  return ordenarPor(rows, nombreMostrar)
}

export async function getCliente(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('clientes_maestros').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAll().find((r) => String(r.id) === String(id)) || null
}

export async function saveCliente(data) {
  const payload = { ...data }

  if (!payload.id) {
    let n
    if (isSupabaseConfigured) {
      let c = supabase.from('clientes_maestros').select('*', { count: 'exact', head: true })
      if (payload.empresa_id) c = c.eq('empresa_id', payload.empresa_id)
      const { count } = await c
      n = (count || 0) + 1
    } else {
      n = lsAll().filter((r) => r.empresa_id === payload.empresa_id).length + 1
    }
    if (!payload.contrato_maestro_nro) payload.contrato_maestro_nro = String(n).padStart(4, '0') // 0001, 0002…
    // El contrato HIJO no se fija aquí: se cuenta según los FUEC generados para este cliente.
  }

  let res
  if (isSupabaseConfigured) {
    // Guarda y, si una columna aún no existe en la BD, la omite y reintenta (varias veces).
    const guardar = async (p) => {
      if (p.id) {
        const { id, created_at, ...rest } = p
        return supabase.from('clientes_maestros').update(nulls(rest)).eq('id', id).select().single()
      }
      const { id, ...rest } = p
      return supabase.from('clientes_maestros').insert(nulls(rest)).select().single()
    }
    let p = { ...payload }
    let d, error
    for (let intento = 0; intento < 12; intento++) {
      ;({ data: d, error } = await guardar(p))
      if (!error) break
      if (!/column|schema cache/i.test(error.message || '')) break
      const m = (error.message || '').match(/'([a-z_0-9]+)' column/i)
      if (!m || !(m[1] in p)) break
      const { [m[1]]: _omit, ...sinCol } = p
      p = sinCol
    }
    if (error) throw error
    res = d
  } else {
    const rows = lsAll()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.unshift(payload); res = payload }
    lsSave(rows); res = res || payload
  }
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Cliente', descripcion: nombreMostrar(res), empresa_id: res.empresa_id })
  return res
}

export async function deleteCliente(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('clientes_maestros').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSave(lsAll().filter((r) => String(r.id) !== String(id)))
}

export function nombreMostrar(c) {
  if (c.tipo_persona === 'juridica') return c.compania || '(Sin nombre)'
  return `${c.nombres || ''} ${c.apellidos || ''}`.trim() || '(Sin nombre)'
}

// Contrato maestro automático: "Grupo específico de personas o particulares".
export const OBJETO_GRUPO = 'CONTRATO PARA TRANSPORTE ESPECÍFICO DE USUARIOS (TRANSPORTE DE PERSONAS PARTICULARES) Transporte expreso de un grupo homogéneo de personas desde un mismo lugar de origen a un mismo lugar de destino de acuerdo a las normas legales vigentes que rigen para la prestación del Servicio Público de Transporte Terrestre Automotor Especial'

export async function asegurarContratoGrupo(empresaId) {
  if (!empresaId) return
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('clientes_maestros').select('id').eq('empresa_id', empresaId).eq('es_grupo_especifico', true).limit(1)
    if (data && data.length) return
  } else {
    seedDemo()
    if (lsAll().some((r) => r.empresa_id === empresaId && r.es_grupo_especifico)) return
  }
  await saveCliente({
    empresa_id: empresaId, tipo_persona: 'juridica',
    compania: 'CONTRATO GRUPO ESPECÍFICO DE PERSONAS O PARTICULARES',
    objeto_contrato: OBJETO_GRUPO, asignar_objeto: true, es_grupo_especifico: true, estado: 'activo',
  })
}

// Cuenta los FUEC (contratos hijo) generados para un cliente maestro.
// Cada FUEC generado a nombre del maestro suma un "contrato hijo".
export async function contarFuecCliente(clienteId) {
  if (!clienteId) return 0
  if (isSupabaseConfigured) {
    const { count, error } = await supabase.from('fuec').select('*', { count: 'exact', head: true }).eq('cliente_id', clienteId)
    if (error) return 0 // la tabla fuec se crea con el módulo 4.6
    return count || 0
  }
  try {
    const rows = JSON.parse(localStorage.getItem('movtek_fuec') || '[]')
    return rows.filter((r) => String(r.cliente_id) === String(clienteId)).length
  } catch { return 0 }
}

// ---------------- MÓDULO 4.2: CONDUCTORES (empleados) ----------------
const LS_KEY_C = 'movtek_conductores'
function lsAllC() { try { return JSON.parse(localStorage.getItem(LS_KEY_C) || '[]') } catch { return [] } }
function lsSaveC(rows) { try { localStorage.setItem(LS_KEY_C, JSON.stringify(rows)) } catch {} }

function seedConductores() {
  if (lsAllC().length) return
  lsSaveC([
    {
      id: 'dc1', empresa_id: 'e1', tipo_identificacion: 'Cédula', documento: '0923456789',
      nombres: 'Luis', apellidos: 'Mendoza', celular: '0981234567', whatsapp: '0981234567',
      ciudad: 'Guayaquil', rh: 'O+', genero: 'Masculino', fecha_nacimiento: '1988-04-12',
      licencia_numero: 'B-884512', categoria_licencia: 'C2', licencia_vencimiento: '2027-05-30',
      correo: 'luis.mendoza@correo.com', estado_habilitacion: 'activo',
      tipo_direccion: 'tradicional', direccion: 'Cdla. Alborada, etapa 5 mz 12',
      salario_base: '850', eps: 'Sura', arl: 'Positiva', afp: 'Porvenir', banco: 'Bancolombia',
      tipo_cuenta: 'Ahorros', no_cuenta: '12345678', existen_comparendos: 'NO',
    },
    {
      id: 'dc2', empresa_id: 'e1', tipo_identificacion: 'Cédula', documento: '0934567890',
      nombres: 'Jorge', apellidos: 'Paredes', celular: '0991000222', whatsapp: '',
      ciudad: 'Durán', rh: 'A+', genero: 'Masculino', fecha_nacimiento: '1992-11-03',
      licencia_numero: 'B-771203', categoria_licencia: 'C1', licencia_vencimiento: '2026-02-18',
      correo: 'jorge.paredes@correo.com', estado_habilitacion: 'inactivo',
      tipo_direccion: 'tradicional', direccion: 'Km 8.5 vía a Daule',
      existen_comparendos: 'SI', ultima_revision_comparendos: '2025-09-10',
    },
  ])
}

export async function listConductores({ empresaId = null, documento = '', nombre = '', estado = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('conductores').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (documento) q = q.ilike('documento', `%${documento}%`)
    if (estado) q = q.eq('estado_habilitacion', estado)
    if (nombre) q = q.or(`nombres.ilike.%${nombre}%,apellidos.ilike.%${nombre}%`)
    const { data, error } = await q
    if (error) throw error
    return ordenarPor(data, nombreConductor)
  }
  seedConductores()
  let rows = lsAllC()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (documento) rows = rows.filter((r) => (r.documento || '').toLowerCase().includes(documento.toLowerCase()))
  if (estado) rows = rows.filter((r) => (r.estado_habilitacion || 'activo') === estado)
  if (nombre) {
    const n = nombre.toLowerCase()
    rows = rows.filter((r) => `${r.nombres || ''} ${r.apellidos || ''}`.toLowerCase().includes(n))
  }
  return ordenarPor(rows, nombreConductor)
}

export async function getConductor(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('conductores').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllC().find((r) => String(r.id) === String(id)) || null
}

// Inserta/actualiza una fila tolerando columnas que aún no existen en la base
// (si una columna nueva falta, la quita y reintenta; así no rompe por un ALTER pendiente).
async function guardarFilaTolerante(tabla, payload) {
  let p = { ...payload }
  for (let i = 0; i < 12; i++) {
    let q
    if (p.id) { const { id, created_at, ...rest } = p; q = supabase.from(tabla).update(nulls(rest)).eq('id', id).select().single() }
    else { const { id, ...rest } = p; q = supabase.from(tabla).insert(nulls(rest)).select().single() }
    const { data: d, error } = await q
    if (!error) return d
    if (!/column|schema cache/i.test(error.message || '')) throw error
    const m = (error.message || '').match(/'([a-z_0-9]+)' column/i)
    if (!m || !(m[1] in p)) throw error
    const { [m[1]]: _o, ...sin } = p; p = sin
  }
  throw new Error('No se pudo guardar.')
}

export async function saveConductor(data) {
  const payload = { ...data }
  let res
  if (isSupabaseConfigured) {
    res = await guardarFilaTolerante('conductores', payload)
  } else {
    const rows = lsAllC()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.unshift(payload); res = payload }
    lsSaveC(rows); res = res || payload
  }
  // Si queda activo, reinicia el reloj de inactividad por FUEC (no se auto-apaga).
  if ((res.estado_habilitacion || 'activo') !== 'inactivo' && res.id) marcarReactivado('cond', res.id)
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Conductor', descripcion: nombreConductor(res), empresa_id: res.empresa_id })
  return res
}

export async function deleteConductor(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('conductores').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveC(lsAllC().filter((r) => String(r.id) !== String(id)))
}

export const nombreConductor = (c) => [c.nombres, c.segundo_nombre, c.apellidos, c.segundo_apellido].map((s) => (s || '').trim()).filter(Boolean).join(' ') || '(Sin nombre)'

export function exportConductoresCsv(rows, empresa = null) {
  const cols = [
    { key: 'documento', label: 'Documento' }, { label: 'Nombre', get: (r) => nombreConductor(r) },
    { key: 'celular', label: 'Celular' }, { key: 'ciudad', label: 'Ciudad' },
    { key: 'licencia_numero', label: 'Licencia' }, { key: 'categoria_licencia', label: 'Categoría' },
    { key: 'licencia_vencimiento', label: 'Vence licencia' }, { key: 'estado_habilitacion', label: 'Habilitación' },
    { key: 'correo', label: 'Correo' },
  ]
  return descargarExcel('Conductores', cols, rows, 'GRUPO DE CONDUCTORES', { empresa })
}

// ---------------- MÓDULO 4.3: PROPIETARIOS ----------------
const LS_KEY_P = 'movtek_propietarios'
function lsAllP() { try { return JSON.parse(localStorage.getItem(LS_KEY_P) || '[]') } catch { return [] } }
function lsSaveP(rows) { try { localStorage.setItem(LS_KEY_P, JSON.stringify(rows)) } catch {} }

function seedPropietarios() {
  if (lsAllP().length) return
  lsSaveP([
    {
      id: 'pp1', empresa_id: 'e1', tipo_persona: 'natural', tipo_identificacion: 'Cédula',
      documento: '0945678912', nombres: 'Ricardo', apellidos: 'Salazar',
      celular: '0982223344', correo: 'ricardo.salazar@correo.com', ciudad: 'Guayaquil', barrio: 'Urdesa',
      tipo_cuenta: 'Ahorros', no_cuenta: '220199887', banco: 'Bancolombia', estado: 'activo',
      tipo_direccion: 'tradicional', direccion: 'Urdesa Central, calle Primera 203',
    },
  ])
}

// Busca si un correo ya está usado por otro propietario (tabla 'propietarios') o conductor
// (tabla 'conductores') de la empresa. Devuelve la ficha repetida o null.
export async function correoDuplicado({ tabla, empresaId, correo, exceptId } = {}) {
  const c = String(correo || '').trim().toLowerCase()
  if (!c) return null
  const lista = tabla === 'conductores'
    ? await listConductores({ empresaId }).catch(() => [])
    : await listPropietarios({ empresaId }).catch(() => [])
  return lista.find((r) => String(r.correo || '').trim().toLowerCase() === c && String(r.id) !== String(exceptId || '')) || null
}

export async function listPropietarios({ empresaId = null, documento = '', nombre = '', estado = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('propietarios').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (documento) q = q.ilike('documento', `%${documento}%`)
    if (estado) q = q.eq('estado', estado)
    if (nombre) q = q.or(`nombres.ilike.%${nombre}%,apellidos.ilike.%${nombre}%,compania.ilike.%${nombre}%`)
    const { data, error } = await q
    if (error) throw error
    return ordenarPor(data, nombrePropietario)
  }
  seedPropietarios()
  let rows = lsAllP()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (documento) rows = rows.filter((r) => (r.documento || '').toLowerCase().includes(documento.toLowerCase()))
  if (estado) rows = rows.filter((r) => (r.estado || 'activo') === estado)
  if (nombre) {
    const n = nombre.toLowerCase()
    rows = rows.filter((r) => `${r.nombres || ''} ${r.apellidos || ''} ${r.compania || ''}`.toLowerCase().includes(n))
  }
  return ordenarPor(rows, nombrePropietario)
}

export async function getPropietario(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('propietarios').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllP().find((r) => String(r.id) === String(id)) || null
}

export async function savePropietario(data) {
  const payload = { ...data }
  let res
  if (isSupabaseConfigured) {
    res = await guardarFilaTolerante('propietarios', payload)
  } else {
    const rows = lsAllP()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.unshift(payload); res = payload }
    lsSaveP(rows); res = res || payload
  }
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Propietario', descripcion: nombrePropietario(res), empresa_id: res.empresa_id })
  return res
}

export async function deletePropietario(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('propietarios').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveP(lsAllP().filter((r) => String(r.id) !== String(id)))
}

export function nombrePropietario(p) {
  if (p.tipo_persona === 'juridica') return p.compania || '(Sin nombre)'
  return [p.nombres, p.segundo_nombre, p.apellidos, p.segundo_apellido].map((s) => (s || '').trim()).filter(Boolean).join(' ') || '(Sin nombre)'
}

export function exportPropietariosCsv(rows, empresa = null) {
  const cols = [
    { key: 'documento', label: 'Documento' }, { label: 'Nombre / Compañía', get: (r) => nombrePropietario(r) },
    { key: 'tipo_persona', label: 'Tipo' }, { key: 'celular', label: 'Celular' }, { key: 'correo', label: 'Correo' },
    { key: 'ciudad', label: 'Ciudad' }, { key: 'banco', label: 'Banco' }, { key: 'no_cuenta', label: 'N° cuenta' },
    { key: 'estado', label: 'Estado' }, { key: 'direccion', label: 'Dirección' },
  ]
  return descargarExcel('Propietarios', cols, rows, 'PROPIETARIOS', { empresa })
}

// ---------------- PERSONAS COMPARTIDAS (evitar duplicados) ----------------
// Busca un documento en conductores y propietarios de la misma empresa.
export async function buscarPersonaPorDocumento({ empresaId, documento }) {
  const doc = (documento || '').trim()
  if (!doc) return { conductor: null, propietario: null }
  if (isSupabaseConfigured) {
    const [c, p] = await Promise.all([
      supabase.from('conductores').select('*').eq('empresa_id', empresaId).eq('documento', doc).limit(1),
      supabase.from('propietarios').select('*').eq('empresa_id', empresaId).eq('documento', doc).limit(1),
    ])
    return { conductor: c.data?.[0] || null, propietario: p.data?.[0] || null }
  }
  seedConductores(); seedPropietarios()
  const match = (rows) => rows.find((r) => r.empresa_id === empresaId && (r.documento || '').trim() === doc) || null
  return { conductor: match(lsAllC()), propietario: match(lsAllP()) }
}

// Campos que comparten conductor y propietario (para copiar de uno a otro).
export function datosComunes(src = {}) {
  return {
    tipo_identificacion: src.tipo_identificacion || '',
    nombres: src.nombres || '',
    segundo_nombre: src.segundo_nombre || '',
    apellidos: src.apellidos || '',
    segundo_apellido: src.segundo_apellido || '',
    telefono_casa: src.telefono_casa || '',
    celular: src.celular || '',
    correo: src.correo || '',
    ciudad: src.ciudad || '',
    tipo_direccion: src.tipo_direccion || 'catastral',
    direccion: src.direccion || '',
  }
}

// ---------------- MÓDULO 4.4: EMPRESAS TRANSPORTADORAS ----------------
const LS_KEY_T = 'movtek_transportadoras'
function lsAllT() { try { return JSON.parse(localStorage.getItem(LS_KEY_T) || '[]') } catch { return [] } }
function lsSaveT(rows) { try { localStorage.setItem(LS_KEY_T, JSON.stringify(rows)) } catch {} }

function seedTransportadoras() {
  if (lsAllT().length) return
  lsSaveT([
    {
      id: 'tr1', empresa_id: 'e1', tipo_persona: 'juridica', compania: 'Transportes Unidos del Sur S.A.',
      tipo_identificacion: 'RUC', documento: '0992345678001', telefono_oficina: '04 2998877',
      celular: '0990001122', correo: 'contacto@tusur.com', estado: 'activo',
      doc_responsable: '0912345678', nombre_responsable: 'Ana Herrera', resolucion: 'ANT-2023-1182',
      tipo_direccion: 'tradicional', direccion: 'Av. Juan Tanca Marengo km 2.5',
    },
  ])
}

export async function listTransportadoras({ empresaId = null, documento = '', nombre = '', estado = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('empresas_transportadoras').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (documento) q = q.ilike('documento', `%${documento}%`)
    if (estado) q = q.eq('estado', estado)
    if (nombre) q = q.or(`nombres.ilike.%${nombre}%,apellidos.ilike.%${nombre}%,compania.ilike.%${nombre}%`)
    const { data, error } = await q
    if (error) throw error
    return ordenarPor(data, nombreTransportadora)
  }
  seedTransportadoras()
  let rows = lsAllT()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (documento) rows = rows.filter((r) => (r.documento || '').toLowerCase().includes(documento.toLowerCase()))
  if (estado) rows = rows.filter((r) => (r.estado || 'activo') === estado)
  if (nombre) {
    const n = nombre.toLowerCase()
    rows = rows.filter((r) => `${r.nombres || ''} ${r.apellidos || ''} ${r.compania || ''}`.toLowerCase().includes(n))
  }
  return ordenarPor(rows, nombreTransportadora)
}

export async function getTransportadora(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('empresas_transportadoras').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllT().find((r) => String(r.id) === String(id)) || null
}

export async function buscarTransportadoraPorDocumento({ empresaId, documento }) {
  const doc = (documento || '').trim()
  if (!doc) return null
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('empresas_transportadoras').select('*').eq('empresa_id', empresaId).eq('documento', doc).limit(1)
    return data?.[0] || null
  }
  seedTransportadoras()
  return lsAllT().find((r) => r.empresa_id === empresaId && (r.documento || '').trim() === doc) || null
}

export async function saveTransportadora(data) {
  const payload = { ...data }
  let res
  if (isSupabaseConfigured) {
    if (payload.id) {
      const { id, created_at, ...rest } = payload
      const { data: d, error } = await supabase.from('empresas_transportadoras').update(nulls(rest)).eq('id', id).select().single()
      if (error) throw error
      res = d
    } else {
      delete payload.id
      const { data: d, error } = await supabase.from('empresas_transportadoras').insert(nulls(payload)).select().single()
      if (error) throw error
      res = d
    }
  } else {
    const rows = lsAllT()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.unshift(payload); res = payload }
    lsSaveT(rows); res = res || payload
  }
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Empresa transp.', descripcion: nombreTransportadora(res), empresa_id: res.empresa_id })
  return res
}

export async function deleteTransportadora(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('empresas_transportadoras').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveT(lsAllT().filter((r) => String(r.id) !== String(id)))
}

export function nombreTransportadora(t) {
  if (t.tipo_persona === 'juridica') return t.compania || '(Sin nombre)'
  return `${t.nombres || ''} ${t.apellidos || ''}`.trim() || '(Sin nombre)'
}

export function exportTransportadorasCsv(rows, empresa = null) {
  const cols = [
    { key: 'documento', label: 'Documento' }, { label: 'Nombre / Compañía', get: (r) => nombreTransportadora(r) },
    { key: 'tipo_persona', label: 'Tipo' }, { key: 'celular', label: 'Celular' }, { key: 'correo', label: 'Correo' },
    { key: 'nombre_responsable', label: 'Responsable' }, { key: 'resolucion', label: 'Resolución' }, { key: 'estado', label: 'Estado' },
  ]
  return descargarExcel('Empresas_transportadoras', cols, rows, 'EMPRESAS TRANSPORTADORAS', { empresa })
}

// ---------------- MÓDULO 4.5: VEHÍCULOS ----------------
const LS_KEY_V = 'movtek_vehiculos'
function lsAllV() { try { return JSON.parse(localStorage.getItem(LS_KEY_V) || '[]') } catch { return [] } }
function lsSaveV(rows) { try { localStorage.setItem(LS_KEY_V, JSON.stringify(rows)) } catch {} }

function seedVehiculos() {
  if (lsAllV().length) return
  lsSaveV([
    {
      id: 'vh1', empresa_id: 'e1', placa: 'PBA-4471', numero_interno: '28', modelo: '2019',
      clase: 'Microbús', marca: 'Hyundai', linea: 'County', cilindraje: '3907', vehiculo_servicio: 'PUBLICO',
      capacidad: '26', color: 'Blanco', carroceria: 'Microbús', tipo_combustible: 'Diésel',
      aseguradora_soat: 'Sura', fecha_venc_soat: '2027-03-12',
      propietario_id: 'pp1', transportadora_id: 'tr1', estado: 'activo', desvinculacion: 'NO',
      tiene_convenio: 'NO', ciudad_matricula: 'Guayaquil', fecha_matricula: '2019-05-10',
    },
  ])
}

export async function listVehiculos({ empresaId = null, placa = '', movil = '', estado = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('vehiculos').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (placa) q = q.ilike('placa', `%${placa}%`)
    if (movil) q = q.ilike('numero_interno', `%${movil}%`)
    if (estado) q = q.eq('estado', estado)
    const { data, error } = await q
    if (error) throw error
    return ordenarPor(data, (v) => v.placa)
  }
  seedVehiculos()
  let rows = lsAllV()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (placa) rows = rows.filter((r) => (r.placa || '').toLowerCase().includes(placa.toLowerCase()))
  if (movil) rows = rows.filter((r) => (r.numero_interno || '').toLowerCase().includes(movil.toLowerCase()))
  if (estado) rows = rows.filter((r) => (r.estado || 'activo') === estado)
  return ordenarPor(rows, (v) => v.placa)
}

export async function getVehiculo(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('vehiculos').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllV().find((r) => String(r.id) === String(id)) || null
}

export async function buscarVehiculoPorPlaca({ empresaId, placa }) {
  const pl = (placa || '').trim().toUpperCase()
  if (!pl) return null
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('vehiculos').select('*').eq('empresa_id', empresaId).ilike('placa', pl).limit(1)
    return data?.[0] || null
  }
  seedVehiculos()
  return lsAllV().find((r) => r.empresa_id === empresaId && (r.placa || '').trim().toUpperCase() === pl) || null
}

export async function saveVehiculo(data) {
  const payload = { ...data }
  let res
  if (isSupabaseConfigured) {
    // Si una columna "nueva" aún no existe en la base, la omite y reintenta (tolerante).
    const faltaCol = (e) => /does not exist|schema cache|PGRST204|42703/i.test((e?.message || '') + ' ' + (e?.code || ''))
    const OPC = ['excluir_rodamiento_auto']
    const run = async (p) => {
      if (p.id) { const { id, created_at, ...rest } = p; return supabase.from('vehiculos').update(nulls(rest)).eq('id', id).select().single() }
      const { id, ...ins } = p; return supabase.from('vehiculos').insert(nulls(ins)).select().single()
    }
    let { data: d, error } = await run(payload)
    if (error && faltaCol(error) && OPC.some((c) => c in payload)) {
      const sinCol = { ...payload }; OPC.forEach((c) => delete sinCol[c])
      ;({ data: d, error } = await run(sinCol))
    }
    if (error) throw error
    res = d
  } else {
    const rows = lsAllV()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.unshift(payload); res = payload }
    lsSaveV(rows); res = res || payload
  }
  // Si queda activo, reinicia el reloj de inactividad por FUEC (no se auto-apaga).
  if ((res.estado || 'activo') !== 'inactivo' && res.id) marcarReactivado('veh', res.id)
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Vehículo', descripcion: res.placa || '', empresa_id: res.empresa_id })
  return res
}

export async function deleteVehiculo(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('vehiculos').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveV(lsAllV().filter((r) => String(r.id) !== String(id)))
}

// Cuenta los FUEC generados para un vehículo (se llena con el módulo 4.6).
export async function contarFuecVehiculo(vehiculoId) {
  if (!vehiculoId) return 0
  if (isSupabaseConfigured) {
    const { count, error } = await supabase.from('fuec').select('*', { count: 'exact', head: true }).eq('vehiculo_id', vehiculoId)
    if (error) return 0
    return count || 0
  }
  try {
    const rows = JSON.parse(localStorage.getItem('movtek_fuec') || '[]')
    return rows.filter((r) => String(r.vehiculo_id) === String(vehiculoId)).length
  } catch { return 0 }
}

export function exportVehiculosCsv(rows, empresa = null) {
  const cols = [
    { key: 'placa', label: 'Placa' }, { key: 'numero_interno', label: 'Móvil' }, { key: 'clase', label: 'Clase' },
    { key: 'marca', label: 'Marca' }, { key: 'linea', label: 'Línea' }, { key: 'modelo', label: 'Modelo' },
    { key: 'color', label: 'Color' }, { key: 'tipo_combustible', label: 'Combustible' },
    { key: 'vehiculo_servicio', label: 'Servicio' }, { key: 'estado', label: 'Estado' },
  ]
  return descargarExcel('Parque_automotor', cols, rows, 'PARQUE AUTOMOTOR', { empresa })
}

// ---------------- MÓDULO 4.11: MATRIZ DE DESTINOS (ciudades de Colombia) ----------------
// Catálogo GLOBAL (compartido por todas las empresas).
const LS_KEY_D = 'movtek_destinos'
function lsAllD() { try { return JSON.parse(localStorage.getItem(LS_KEY_D) || '[]') } catch { return [] } }
function lsSaveD(rows) { try { localStorage.setItem(LS_KEY_D, JSON.stringify(rows)) } catch {} }
function seedDestinos() {
  if (lsAllD().length) return
  lsSaveD(catalogoDestinos().map((c) => ({ id: newId(), ...c })))
}

export async function contarDestinos() {
  if (isSupabaseConfigured) {
    const { count } = await supabase.from('destinos').select('*', { count: 'exact', head: true })
    return count || 0
  }
  seedDestinos()
  return lsAllD().length
}

// Trae TODAS las filas de una consulta, superando el tope de 1000 filas por
// petición de Supabase (pagina con .range hasta que ya no vengan más).
// `construir` debe devolver un query nuevo en cada llamada.
async function traerTodo(construir) {
  const PAG = 1000
  let desde = 0
  let todos = []
  for (;;) {
    const { data, error } = await construir().range(desde, desde + PAG - 1)
    if (error) throw error
    todos = todos.concat(data || [])
    if (!data || data.length < PAG) break
    desde += PAG
  }
  return todos
}

export async function listDestinos({ departamento = '', q = '' } = {}) {
  if (isSupabaseConfigured) {
    return await traerTodo(() => {
      let query = supabase.from('destinos').select('*').order('nombre')
      if (departamento) query = query.eq('departamento', departamento)
      if (q) query = query.ilike('nombre', `%${q}%`)
      return query
    })
  }
  seedDestinos()
  let rows = lsAllD().slice().sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''))
  if (departamento) rows = rows.filter((r) => r.departamento === departamento)
  if (q) rows = rows.filter((r) => (r.nombre || '').toLowerCase().includes(q.toLowerCase()))
  return rows
}

export async function saveDestino(data) {
  const payload = { ...data }
  if (isSupabaseConfigured) {
    if (payload.id) {
      const { id, created_at, ...rest } = payload
      const { data: d, error } = await supabase.from('destinos').update(nulls(rest)).eq('id', id).select().single()
      if (error) throw error
      return d
    }
    delete payload.id
    const { data: d, error } = await supabase.from('destinos').insert(nulls(payload)).select().single()
    if (error) throw error
    return d
  }
  const rows = lsAllD()
  if (payload.id) {
    const i = rows.findIndex((r) => String(r.id) === String(payload.id))
    if (i >= 0) rows[i] = { ...rows[i], ...payload }
  } else {
    payload.id = newId()
    rows.push(payload)
  }
  lsSaveD(rows)
  return payload
}

export async function deleteDestino(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('destinos').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveD(lsAllD().filter((r) => String(r.id) !== String(id)))
}

// Importa el catálogo completo de Colombia (departamentos + ciudades).
// Idempotente: solo agrega los municipios que FALTEN (no duplica los ya existentes),
// así se puede reimportar cuando se amplía la lista.
export async function importarCatalogoDestinos() {
  const cat = catalogoDestinos()
  const clave = (d) => `${d.departamento}||${String(d.nombre || '').trim().toLowerCase()}`
  if (isSupabaseConfigured) {
    const existentes = await traerTodo(() => supabase.from('destinos').select('departamento,nombre'))
    const yaHay = new Set((existentes || []).map(clave))
    const faltan = cat.filter((c) => !yaHay.has(clave(c)))
    for (let i = 0; i < faltan.length; i += 200) {
      const lote = faltan.slice(i, i + 200)
      if (lote.length) { const { error } = await supabase.from('destinos').insert(lote); if (error) throw error }
    }
    return faltan.length
  }
  const prev = lsAllD()
  const yaHay = new Set(prev.map(clave))
  const faltan = cat.filter((c) => !yaHay.has(clave(c)))
  lsSaveD([...prev, ...faltan.map((c) => ({ id: newId(), ...c }))])
  return faltan.length
}

// Elimina del catálogo los nombres específicos de áreas metropolitanas
// (p. ej. "Área Metropolitana de Barranquilla"): se reemplazan por la genérica
// "Área metropolitana" que ya viene en cada departamento.
export async function limpiarAreasMetroEspecificas() {
  let borrados = 0
  const nombres = AREAS_METROPOLITANAS.map((a) => a.nombre)
  if (isSupabaseConfigured) {
    for (const nombre of nombres) {
      const { data } = await supabase.from('destinos').select('id').eq('nombre', nombre)
      for (const r of (data || [])) { await supabase.from('destinos').delete().eq('id', r.id); borrados++ }
    }
    return borrados
  }
  const prev = lsAllD()
  const keep = prev.filter((r) => !nombres.includes(r.nombre))
  borrados = prev.length - keep.length
  lsSaveD(keep)
  return borrados
}

// Elimina destinos DUPLICADos: mismo departamento y mismo nombre (sin distinguir
// mayúsculas, tildes ni espacios). Conserva uno por grupo (prefiere el activo) y
// borra los demás. Devuelve cuántos borró.
export async function eliminarDestinosDuplicados() {
  const clave = (r) => `${r.departamento}||${claveCiudad(r.nombre)}`
  const idsABorrar = (lista) => {
    const grupos = new Map()
    for (const r of lista) { const k = clave(r); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r) }
    const borrar = []
    for (const g of grupos.values()) {
      if (g.length < 2) continue
      g.sort((a, b) => {
        const act = (a.estado === 'inactivo' ? 1 : 0) - (b.estado === 'inactivo' ? 1 : 0) // conserva un activo
        if (act) return act
        // a igualdad, conserva el que ya está escrito con el nombre preferido
        const pa = nombrePreferidoCiudad(a.nombre) === a.nombre ? 0 : 1
        const pb = nombrePreferidoCiudad(b.nombre) === b.nombre ? 0 : 1
        return pa - pb
      })
      for (const r of g.slice(1)) borrar.push(r.id)
    }
    return borrar
  }
  if (isSupabaseConfigured) {
    const data = await traerTodo(() => supabase.from('destinos').select('id,departamento,nombre,estado'))
    const borrar = idsABorrar(data || [])
    for (let i = 0; i < borrar.length; i += 100) {
      const lote = borrar.slice(i, i + 100)
      if (lote.length) { const { error: e2 } = await supabase.from('destinos').delete().in('id', lote); if (e2) throw e2 }
    }
    return borrar.length
  }
  const rows = lsAllD()
  const borrar = new Set(idsABorrar(rows).map(String))
  const keep = rows.filter((r) => !borrar.has(String(r.id)))
  lsSaveD(keep)
  return rows.length - keep.length
}

// ---------------- MÓDULO 4.6: FUEC ----------------
const LS_KEY_F = 'movtek_fuec'
function lsAllF() { try { return JSON.parse(localStorage.getItem(LS_KEY_F) || '[]') } catch { return [] } }
function lsSaveF(rows) { try { localStorage.setItem(LS_KEY_F, JSON.stringify(rows)) } catch {} }

export async function listFuec({ empresaId = null, placa = '', movil = '', contrato_hijo = '', contrato_maestro = '', desde = '', hasta = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('fuec').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (placa) q = q.ilike('placa', `%${placa}%`)
    if (movil) q = q.ilike('movil', `%${movil}%`)
    if (contrato_hijo) q = q.ilike('contrato_hijo', `%${contrato_hijo}%`)
    if (contrato_maestro) q = q.ilike('no_maestro', `%${contrato_maestro}%`)
    if (desde) q = q.gte('created_at', desde)
    if (hasta) q = q.lte('created_at', hasta + 'T23:59:59')
    const { data, error } = await q
    if (error) throw error
    return data
  }
  let rows = lsAllF()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (placa) rows = rows.filter((r) => (r.placa || '').toLowerCase().includes(placa.toLowerCase()))
  if (movil) rows = rows.filter((r) => (r.movil || '').toLowerCase().includes(movil.toLowerCase()))
  if (contrato_hijo) rows = rows.filter((r) => (r.contrato_hijo || '').includes(contrato_hijo))
  if (contrato_maestro) rows = rows.filter((r) => (r.no_maestro || '').includes(contrato_maestro))
  if (desde) rows = rows.filter((r) => (r.created_at || '').slice(0, 10) >= desde)
  if (hasta) rows = rows.filter((r) => (r.created_at || '').slice(0, 10) <= hasta)
  return rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
}

export async function getFuec(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('fuec').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllF().find((r) => String(r.id) === String(id)) || null
}

export async function saveFuec(data) {
  const payload = { ...data }
  if (!payload.id) {
    // Contrato hijo consecutivo por cliente maestro (máximo 9999).
    const n = await contarFuecCliente(payload.cliente_id)
    if (n >= 9999) throw new Error('Este contrato maestro alcanzó el límite de 9999 FUEC (contrato hijo). No se pueden generar más con este contrato.')
    // Usa el consecutivo indicado en el formulario; si no, el siguiente automático.
    payload.contrato_hijo = (payload.contrato_hijo && String(payload.contrato_hijo).replace(/\D/g, ''))
      ? String(payload.contrato_hijo).replace(/\D/g, '').padStart(4, '0')
      : String(n + 1).padStart(4, '0')
    // Número único del FUEC: si el formulario ya lo calculó (formato oficial), se respeta.
    if (!payload.numero_fuec) {
      const d = new Date()
      const p2 = (x) => String(x).padStart(2, '0')
      const ymd = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`
      const maestro = (payload.no_maestro || '').replace(/\D/g, '').padStart(4, '0')
      payload.numero_fuec = `${ymd}${maestro}${payload.contrato_hijo}`
    }
  }
  const esNuevo = !data.id
  let res
  if (isSupabaseConfigured) {
    res = await guardarFilaTolerante('fuec', payload)
  } else {
    const rows = lsAllF()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else {
      payload.id = newId()
      payload.created_at = new Date().toISOString()
      rows.unshift(payload)
      res = payload
    }
    lsSaveF(rows); res = res || payload
  }
  registrarCambio({ accion: esNuevo ? 'crear' : 'editar', entidad: 'FUEC', descripcion: `${res.no_maestro || ''}-${res.contrato_hijo || ''}`, empresa_id: res.empresa_id })
  return res
}

export async function deleteFuec(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('fuec').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveF(lsAllF().filter((r) => String(r.id) !== String(id)))
}

// ---------- Inactivación automática por inactividad de FUEC ----------
// Un vehículo o conductor que lleve este número de meses SIN aparecer en un FUEC
// se marca automáticamente como inactivo. Si nunca tuvo FUEC, se cuenta desde la
// fecha en que se registró (created_at). Siempre se puede reactivar con un clic
// (reactivarVehiculo / reactivarConductor), y reactivar reinicia el reloj.
export const FUEC_INACTIVIDAD_MESES = 3

// "Escudo": al reactivar (o editar) un registro activo se guarda la fecha para no
// volver a apagarlo durante otros 3 meses. Se guarda local (por dispositivo).
const LS_KEY_REACT = 'movtek_fuec_reactivados'
function lsReact() { try { return JSON.parse(localStorage.getItem(LS_KEY_REACT) || '{}') } catch { return {} } }
export function marcarReactivado(tipo, id) {
  if (!id) return
  try { const o = lsReact(); o[`${tipo}:${id}`] = new Date().toISOString(); localStorage.setItem(LS_KEY_REACT, JSON.stringify(o)) } catch {}
}
function reactivadoMs(tipo, id) { const v = lsReact()[`${tipo}:${id}`]; const t = v ? Date.parse(v) : 0; return t || 0 }

// Marca activo un vehículo/conductor y reinicia su reloj de inactividad (3 meses).
export async function reactivarVehiculo(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('vehiculos').update({ estado: 'activo' }).eq('id', id); if (error) throw error }
  else { const rows = lsAllV(); const i = rows.findIndex((r) => String(r.id) === String(id)); if (i >= 0) { rows[i].estado = 'activo'; lsSaveV(rows) } }
  marcarReactivado('veh', id)
}
export async function reactivarConductor(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('conductores').update({ estado_habilitacion: 'activo' }).eq('id', id); if (error) throw error }
  else { const rows = lsAllC(); const i = rows.findIndex((r) => String(r.id) === String(id)); if (i >= 0) { rows[i].estado_habilitacion = 'activo'; lsSaveC(rows) } }
  marcarReactivado('cond', id)
}

const LS_KEY_AUTOFUEC = 'movtek_fuec_auto_run' // { [empresaId]: isoTimestamp } para no repetir la pasada

// Recorre vehículos y conductores ACTIVOS de la empresa y marca inactivos los que
// llevan >= FUEC_INACTIVIDAD_MESES meses sin FUEC. Devuelve lo que inactivó:
// { vehiculos: [placas], conductores: [nombres] }.
export async function autoInactivarPorFuec({ empresaId, forzar = false } = {}) {
  const vacio = { vehiculos: [], conductores: [] }
  if (!empresaId) return vacio
  // Throttle: como mucho una pasada cada 6 h por empresa.
  if (!forzar) {
    try {
      const prev = JSON.parse(localStorage.getItem(LS_KEY_AUTOFUEC) || '{}')
      const last = prev[empresaId] ? Date.parse(prev[empresaId]) : 0
      if (last && Date.now() - last < 6 * 3600 * 1000) return vacio
    } catch {}
  }
  const dc = new Date(); dc.setMonth(dc.getMonth() - FUEC_INACTIVIDAD_MESES)
  const corte = dc.getTime()

  const [fuecs, vehiculos, conductores] = await Promise.all([
    listFuec({ empresaId }).catch(() => []),
    listVehiculos({ empresaId }).catch(() => []),
    listConductores({ empresaId }).catch(() => []),
  ])

  // Fecha del último FUEC por vehículo y por conductor (por id y por documento).
  const ultVeh = {}, ultCond = {}
  const anota = (map, key, iso) => { if (!key) return; const t = Date.parse(iso || '') || 0; if (t > (map[key] || 0)) map[key] = t }
  for (const f of fuecs || []) {
    anota(ultVeh, String(f.vehiculo_id || ''), f.created_at)
    for (const c of (f.conductores || [])) { anota(ultCond, String(c.id || ''), f.created_at); anota(ultCond, `doc:${c.documento || ''}`, f.created_at) }
  }
  // Fecha de referencia = último FUEC; si nunca tuvo, su fecha de registro; y nunca
  // antes de una reactivación manual reciente. 0 = desconocida → NO se toca.
  const referencia = (ultimo, createdAt, reMs) => {
    const base = ultimo || (Date.parse(createdAt || '') || 0)
    return Math.max(base, reMs || 0)
  }

  const cambV = []
  for (const v of vehiculos || []) {
    if ((v.estado || 'activo') === 'inactivo') continue
    const re = reactivadoMs('veh', v.id)
    const ref = referencia(ultVeh[String(v.id)], v.created_at, re)
    if (ref && ref < corte) cambV.push(v)
  }
  const cambC = []
  for (const c of conductores || []) {
    if ((c.estado_habilitacion || 'activo') === 'inactivo') continue
    const re = reactivadoMs('cond', c.id)
    const ultimo = Math.max(ultCond[String(c.id)] || 0, ultCond[`doc:${c.documento || ''}`] || 0)
    const ref = referencia(ultimo, c.created_at, re)
    if (ref && ref < corte) cambC.push(c)
  }

  for (const v of cambV) {
    try {
      if (isSupabaseConfigured) await supabase.from('vehiculos').update({ estado: 'inactivo' }).eq('id', v.id)
      else { const rows = lsAllV(); const i = rows.findIndex((r) => String(r.id) === String(v.id)); if (i >= 0) { rows[i].estado = 'inactivo'; lsSaveV(rows) } }
      registrarCambio({ accion: 'editar', entidad: 'Vehículo', descripcion: `${v.placa || ''} → inactivo automático (${FUEC_INACTIVIDAD_MESES} meses sin FUEC)`, empresa_id: v.empresa_id })
    } catch {}
  }
  for (const c of cambC) {
    try {
      if (isSupabaseConfigured) await supabase.from('conductores').update({ estado_habilitacion: 'inactivo' }).eq('id', c.id)
      else { const rows = lsAllC(); const i = rows.findIndex((r) => String(r.id) === String(c.id)); if (i >= 0) { rows[i].estado_habilitacion = 'inactivo'; lsSaveC(rows) } }
      registrarCambio({ accion: 'editar', entidad: 'Conductor', descripcion: `${nombreConductor(c)} → inactivo automático (${FUEC_INACTIVIDAD_MESES} meses sin FUEC)`, empresa_id: c.empresa_id })
    } catch {}
  }
  try { const prev = JSON.parse(localStorage.getItem(LS_KEY_AUTOFUEC) || '{}'); prev[empresaId] = new Date().toISOString(); localStorage.setItem(LS_KEY_AUTOFUEC, JSON.stringify(prev)) } catch {}
  return { vehiculos: cambV.map((v) => v.placa || v.numero_interno || 'Vehículo'), conductores: cambC.map((c) => nombreConductor(c)) }
}

// Verificación PÚBLICA (QR, sin login): devuelve SOLO el FUEC consultado + su empresa,
// vía un RPC seguro. Respaldo a lectura directa por si aún no se ha corrido el SQL.
export async function verificarFuecPublico(id) {
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.rpc('verificar_fuec', { p_id: id })
      if (!error && data) return { fuec: data.fuec || null, empresa: data.empresa || null }
    } catch {}
  }
  const fuec = await getFuec(id).catch(() => null)
  const empresa = fuec?.empresa_id ? await getEmpresa(fuec.empresa_id).catch(() => null) : null
  return { fuec, empresa }
}

// Duplica un FUEC (genera un nuevo contrato hijo).
export async function duplicarFuec(id) {
  const orig = await getFuec(id)
  if (!orig) return null
  const { id: _id, contrato_hijo, created_at, ...rest } = orig
  return saveFuec(rest)
}

// Verifica si el vehículo, conductor(es) o contrato maestro de un FUEC están inhabilitados.
export async function verificarHabilitacionFuec(f) {
  if (!f) return []
  const avisos = []
  if (f.vehiculo_id) {
    const v = await getVehiculo(f.vehiculo_id).catch(() => null)
    if (v && v.estado === 'inactivo') avisos.push(`El vehículo ${v.placa || ''} está inhabilitado.`)
  }
  if (f.cliente_id) {
    const c = await getCliente(f.cliente_id).catch(() => null)
    if (c && c.estado === 'inactivo') avisos.push(`El contrato maestro "${nombreMostrar(c)}" está inhabilitado.`)
  }
  for (const cond of (f.conductores || [])) {
    if (!cond.id) continue
    const cc = await getConductor(cond.id).catch(() => null)
    if (cc && cc.estado_habilitacion === 'inactivo') avisos.push(`El conductor ${cc.nombres || ''} ${cc.apellidos || ''} está inhabilitado.`)
  }
  return avisos
}

// Texto del itinerario: "CIUDAD ORIGEN - CIUDAD DESTINO".
export function itinerarioTexto(f) {
  const its = f.itinerarios || []
  return its.map((i) => `${i.ciudad_origen || ''}-${i.ciudad_destino || ''}`).join(', ')
}
export function ocasionalTexto(f) {
  return f.contratante_nombre || (f.contratantes || []).map((x) => x.nombre).join(', ')
}

export function exportFuecCsv(rows) {
  const cols = [
    ['no_maestro', 'No. Maestro'], ['contrato_hijo', 'Contrato Hijo'], ['placa', 'Placa'], ['movil', 'Móvil'],
    ['objeto_contrato', 'Contratante'], ['ocasional', 'Ocasional'], ['vigencia', 'Vigencia'],
    ['itinerario', 'Itinerario'], ['usuario', 'Usuario'], ['fecha', 'Fecha registro'],
  ]
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = cols.map((c) => esc(c[1])).join(';')
  const body = rows.map((r) => cols.map(([k]) => {
    if (k === 'ocasional') return esc(ocasionalTexto(r))
    if (k === 'itinerario') return esc(itinerarioTexto(r))
    if (k === 'vigencia') return esc(`${r.vigencia_inicio || ''} - ${r.vigencia_fin || ''}`)
    if (k === 'fecha') return esc((r.created_at || '').slice(0, 10))
    return esc(r[k])
  }).join(';')).join('\n')
  descargarCsv('﻿' + head + '\n' + body, 'fuec.csv')
}

export function exportFuecConductoresCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = ['Contrato Hijo', 'Placa', 'Conductor', 'Documento'].map(esc).join(';')
  const lines = []
  for (const r of rows) for (const c of (r.conductores || [])) {
    lines.push([r.contrato_hijo, r.placa, c.nombre, c.documento].map(esc).join(';'))
  }
  descargarCsv('﻿' + head + '\n' + lines.join('\n'), 'fuec_conductores.csv')
}

function descargarCsv(csv, nombre) {
  try {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nombre
    // IMPORTANTE: el enlace debe estar DENTRO del documento para que el clic dispare la
    // descarga en todos los navegadores, y la URL se libera DESPUÉS (con un pequeño retardo),
    // no de inmediato, porque si no el navegador cancela la descarga antes de empezar.
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* noop */ } }, 1500)
    try { alert(`✅ Se generó el archivo "${nombre}".\n\nSi no lo ves, revisa tu carpeta de DESCARGAS (o presiona Ctrl+J en el navegador).`) } catch { /* noop */ }
  } catch (e) {
    console.error('Error al descargar CSV:', e)
    try { alert('No se pudo descargar el archivo. Intenta de nuevo. ' + (e?.message ? `(${e.message})` : '')) } catch { /* noop */ }
  }
}

export function exportClientesCsv(rows, empresa = null) {
  const cols = [
    { key: 'documento', label: 'Documento' }, { label: 'Nombre / Compañía', get: (r) => nombreMostrar(r) },
    { key: 'tipo_persona', label: 'Tipo' }, { key: 'tipo_identificacion', label: 'Identificación' },
    { key: 'celular', label: 'Celular' }, { key: 'telefono_oficina', label: 'Tel. oficina' },
    { key: 'estado', label: 'Estado' }, { key: 'contrato_maestro_nro', label: 'Contrato maestro' },
    { key: 'direccion', label: 'Dirección' },
  ]
  return descargarExcel('Clientes_maestros', cols, rows, 'CLIENTES / CONTRATOS MAESTROS', { empresa })
}

// ---------------- USUARIOS Y ROLES ----------------
// Roles: 'admin' (todo + gestiona usuarios), 'operativo' (crea/edita datos, no usuarios),
// 'propietario' (solo ve su vehículo y conductores, crea FUEC con sus vehículos, edita sus datos).
const LS_KEY_U = 'movtek_usuarios'
function lsAllU() { try { return JSON.parse(localStorage.getItem(LS_KEY_U) || '[]') } catch { return [] } }
function lsSaveU(rows) { try { localStorage.setItem(LS_KEY_U, JSON.stringify(rows)) } catch {} }

function seedUsuarios() {
  if (lsAllU().length) return
  lsSaveU([
    { id: 'u1', empresa_id: 'e1', nombre: 'Administrador', email: 'admin@movtek.co', rol: 'admin', propietario_id: null, estado: 'activo' },
  ])
}

export async function listUsuarios({ empresaId = null } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('usuarios').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    const { data, error } = await q
    if (error) throw error
    return ordenarPor(data, (u) => u.nombre || u.email)
  }
  seedUsuarios()
  let rows = lsAllU()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  return ordenarPor(rows, (u) => u.nombre || u.email)
}

export async function getUsuario(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('usuarios').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllU().find((r) => String(r.id) === String(id)) || null
}

// Busca el usuario por correo (para determinar su rol al iniciar sesión).
// Si hay varias filas con el mismo correo (credenciales duplicadas), prioriza:
// admin > operativo > propietario, y entre iguales, la que esté activa.
function mejorUsuario(rows) {
  // Peso DISTINTO por rol (antes propietario y conductor empataban → el usuario "cambiaba"
  // de rol al azar). Desempate estable por id para que SIEMPRE gane la misma ficha.
  const rango = { admin: 7, admin_empresa: 6, operativo: 5, contabilidad: 4, mantenimiento: 3, propietario: 2, conductor: 1 }
  const peso = (u) => (rango[u.rol] || 1) + (u.estado !== 'inactivo' ? 0.5 : 0)
  return [...rows].sort((a, b) => (peso(b) - peso(a)) || String(a.id).localeCompare(String(b.id)))[0] || null
}

export async function getUsuarioPorEmail(email, preferEmpresaId = null) {
  if (!email) return null
  const norm = String(email).trim().toLowerCase()
  // Si el correo está en varias empresas, prioriza la ficha de la empresa indicada (donde inició sesión).
  const elegir = (rows) => {
    if (preferEmpresaId) {
      const m = (rows || []).find((u) => String(u.empresa_id || '') === String(preferEmpresaId) && u.estado !== 'inactivo')
        || (rows || []).find((u) => String(u.empresa_id || '') === String(preferEmpresaId))
      if (m) return m
    }
    return mejorUsuario(rows)
  }
  if (isSupabaseConfigured) {
    let { data, error } = await supabase.from('usuarios').select('*').ilike('email', norm)
    if (error) throw error // deja que el caller distinga error de "no existe"
    let rows = data || []
    if (!rows.length) {
      // Respaldo: compara normalizando (por si el correo guardado trae espacios o mayúsculas distintas).
      const { data: todos } = await supabase.from('usuarios').select('*')
      rows = (todos || []).filter((u) => String(u.email || '').trim().toLowerCase() === norm)
    }
    return elegir(rows)
  }
  seedUsuarios()
  return elegir(lsAllU().filter((r) => String(r.email || '').trim().toLowerCase() === norm))
}

// Lista los IDs de empresa donde el correo tiene una ficha ACTIVA (para el selector multi-empresa).
export async function empresasDeUsuario(email) {
  if (!email) return []
  const norm = String(email).trim().toLowerCase()
  let rows = []
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('usuarios').select('empresa_id,estado,email').ilike('email', norm)
    rows = data || []
  } else {
    seedUsuarios()
    rows = lsAllU().filter((r) => String(r.email || '').trim().toLowerCase() === norm)
  }
  const ids = rows
    .filter((u) => String(u.email || '').trim().toLowerCase() === norm && u.estado !== 'inactivo' && u.empresa_id)
    .map((u) => String(u.empresa_id))
  return [...new Set(ids)]
}

// Busca un usuario por su nombre de usuario (sin importar mayúsculas).
export async function getUsuarioPorUsername(username) {
  const u = String(username || '').trim().toLowerCase()
  if (!u) return null
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('usuarios').select('*').ilike('username', u)
    return (data || [])[0] || null
  }
  return lsAllU().find((r) => String(r.username || '').trim().toLowerCase() === u) || null
}

export async function saveUsuario(data) {
  const payload = { ...data }
  if (payload.email) payload.email = String(payload.email).trim() // evita espacios que rompen el login
  let res
  if (isSupabaseConfigured) {
    // Tolerante: si falta una columna nueva (p. ej. 'telefono') la omite y reintenta.
    res = await guardarFilaTolerante('usuarios', payload)
  } else {
    const rows = lsAllU()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); rows.unshift(payload); res = payload }
    lsSaveU(rows); res = res || payload
  }
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Usuario', descripcion: `${res.nombre || ''} (${res.email || ''})`, empresa_id: res.empresa_id })
  return res
}

export async function deleteUsuario(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('usuarios').delete().eq('id', id)
    if (error) throw error
    return
  }
  lsSaveU(lsAllU().filter((r) => String(r.id) !== String(id)))
}

export const ROLES = [
  { value: 'admin', label: 'Superadministrador' },
  { value: 'admin_empresa', label: 'Administrador' },
  { value: 'operativo', label: 'Operativo' },
  { value: 'contabilidad', label: 'Contabilidad' },
  { value: 'propietario', label: 'Propietario' },
  { value: 'mantenimiento', label: 'Mantenimiento' },
  { value: 'conductor', label: 'Conductor (app preoperacional)' },
]
export const rolLabel = (v) => (ROLES.find((r) => r.value === v)?.label || v || '—')

// Busca un propietario por su documento en toda la base (para el autoregistro desde el login).
export async function buscarPropietarioGlobalPorDocumento(documento) {
  const doc = String(documento || '').trim()
  if (!doc) return null
  if (isSupabaseConfigured) {
    // RPC pública (SECURITY DEFINER): permite verificar la cédula sin exponer la tabla.
    const { data, error } = await supabase.rpc('propietario_por_documento', { doc })
    if (error) return null
    return (Array.isArray(data) ? data[0] : data) || null
  }
  seedPropietarios()
  return lsAllP().find((p) => String(p.documento || '').trim() === doc) || null
}

// Registra el usuario de un propietario (rol propietario). Requiere que el propietario ya exista.
export async function registrarUsuarioPropietario({ documento, nombre, telefono, direccion, email }) {
  const doc = String(documento || '').trim()
  if (isSupabaseConfigured) {
    // RPC pública (SECURITY DEFINER): crea el usuario del propietario sin requerir sesión previa.
    const { data, error } = await supabase.rpc('registrar_usuario_propietario', {
      doc, p_nombre: nombre || '', p_tel: telefono || '', p_dir: direccion || '', p_email: email || '',
    })
    if (error) return { ok: false, motivo: 'error', error: error.message }
    if (!data || data.ok === false) return { ok: false, motivo: data?.motivo || 'no-propietario' }
    return { ok: true, usuario: { id: data.usuario_id }, propietario: { id: data.propietario_id, empresa_id: data.empresa_id } }
  }
  // Modo demo
  const prop = await buscarPropietarioGlobalPorDocumento(doc)
  if (!prop) return { ok: false, motivo: 'no-propietario' }
  try {
    const patch = { celular: telefono || prop.celular, direccion: direccion || prop.direccion, correo: email || prop.correo }
    const nom = (nombre || '').trim()
    if (nom) {
      if ((prop.tipo_persona || '') === 'juridica') patch.compania = nom
      else if (nom !== `${prop.nombres || ''} ${prop.apellidos || ''}`.trim()) { patch.nombres = nom; patch.apellidos = '' }
    }
    await savePropietario({ ...prop, ...patch })
  } catch {}
  const existentes = await listUsuarios({ empresaId: prop.empresa_id })
  const yaUsuario = existentes.find((u) => String(u.propietario_id) === String(prop.id))
  const base = { empresa_id: prop.empresa_id, nombre: nombre || nombrePropietario(prop), email, rol: 'propietario', propietario_id: prop.id, estado: 'activo' }
  const usuario = await saveUsuario(yaUsuario ? { ...yaUsuario, ...base } : base)
  return { ok: true, usuario, propietario: prop }
}

// ================= PREOPERACIONALES (app de conductores) =================
const LS_KEY_PRE = 'movtek_preop'
function lsAllPre() { try { return JSON.parse(localStorage.getItem(LS_KEY_PRE) || '[]') } catch { return [] } }
function lsSavePre(rows) { try { localStorage.setItem(LS_KEY_PRE, JSON.stringify(rows)) } catch {} }

// Fecha local (YYYY-MM-DD) respetando la zona horaria del equipo.
export const fechaLocalISO = (d = new Date()) => {
  const off = d.getTimezoneOffset() * 60000
  return new Date(d - off).toISOString().slice(0, 10)
}

// Vehículos ACTIVOS asignados al conductor (si no tiene asignados, muestra los activos de la empresa).
export async function vehiculosDeConductor({ empresaId, conductorId }) {
  const todos = await listVehiculos({ empresaId, estado: 'activo' })
  if (!conductorId) return todos
  const asignados = todos.filter((v) => (v.conductores_asignados || []).some((c) => String(c.id) === String(conductorId)))
  return asignados.length ? asignados : todos
}

// Busca la ficha de conductor que corresponde al usuario que inició sesión.
export async function conductorDeUsuario({ empresaId, conductorId, email }) {
  // 1) Por el conductor_id recibido.
  if (conductorId) {
    const c = await getConductor(conductorId).catch(() => null)
    if (c) return c
  }
  if (email) {
    // 2) Por el usuario (email -> su conductor_id guardado).
    const u = await getUsuarioPorEmail(email).catch(() => null)
    if (u?.conductor_id) {
      const c = await getConductor(u.conductor_id).catch(() => null)
      if (c) return c
    }
    // 3) Por el correo guardado en la ficha del conductor.
    const lista = await listConductores({ empresaId }).catch(() => [])
    const norm = String(email).trim().toLowerCase()
    const c = lista.find((x) => String(x.correo || '').trim().toLowerCase() === norm)
    if (c) return c
  }
  return null
}

export async function listPreoperacionales({ empresaId = null, placa = '', conductor = '', desde = '', hasta = '', tipo = '' } = {}) {
  let rows
  if (isSupabaseConfigured) {
    let q = supabase.from('preoperacionales').select('*').order('fecha', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (tipo) q = q.eq('tipo', tipo)
    if (desde) q = q.gte('fecha', desde)
    if (hasta) q = q.lte('fecha', hasta)
    const { data, error } = await q
    if (error) throw error
    rows = data || []
  } else {
    rows = lsAllPre()
    if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
    if (tipo) rows = rows.filter((r) => r.tipo === tipo)
    if (desde) rows = rows.filter((r) => (r.fecha || '') >= desde)
    if (hasta) rows = rows.filter((r) => (r.fecha || '') <= hasta)
    rows.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.hora || '').localeCompare(a.hora || ''))
  }
  if (placa) rows = rows.filter((r) => (r.placa || '').toLowerCase().includes(placa.toLowerCase()))
  if (conductor) rows = rows.filter((r) => (r.conductor_nombre || '').toLowerCase().includes(conductor.toLowerCase()) || (r.conductor_doc || '').includes(conductor))
  return rows
}

export async function getPreoperacional(id) {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('preoperacionales').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsAllPre().find((r) => String(r.id) === String(id)) || null
}

// ¿Ya hizo el conductor su preoperacional (o reportó taller/descanso) hoy para este vehículo?
export async function preoperacionalHoy({ empresaId, vehiculoId, conductorId, fecha = fechaLocalISO() }) {
  const rows = await listPreoperacionales({ empresaId, desde: fecha, hasta: fecha })
  return rows.find((r) => String(r.vehiculo_id) === String(vehiculoId) && (!conductorId || String(r.conductor_id) === String(conductorId))) || null
}

export async function savePreoperacional(data) {
  const payload = { ...data }
  if (!payload.fecha) payload.fecha = fechaLocalISO()
  let res
  if (isSupabaseConfigured) {
    // La firma se sube a Storage (no base64 en la base): solo se guarda la URL.
    if (esDataUrl(payload.firma_url)) payload.firma_url = await subirFirma(payload.firma_url, payload.empresa_id)
    const guardar = async (p) => {
      if (p.id) {
        const { id, created_at, ...rest } = p
        return supabase.from('preoperacionales').update(nulls(rest)).eq('id', id).select().single()
      }
      const { id, ...rest } = p
      return supabase.from('preoperacionales').insert(nulls(rest)).select().single()
    }
    let p = { ...payload }, d, error
    for (let i = 0; i < 12; i++) {
      ;({ data: d, error } = await guardar(p))
      if (!error) break
      if (!/column|schema cache/i.test(error.message || '')) break
      const m = (error.message || '').match(/'([a-z_0-9]+)' column/i)
      if (!m || !(m[1] in p)) break
      const { [m[1]]: _o, ...sin } = p; p = sin
    }
    if (error) throw error
    res = d
  } else {
    const rows = lsAllPre()
    if (payload.id) {
      const i = rows.findIndex((r) => String(r.id) === String(payload.id))
      if (i >= 0) { rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    } else { payload.id = newId(); payload.created_at = new Date().toISOString(); rows.unshift(payload); res = payload }
    lsSavePre(rows); res = res || payload
  }
  registrarCambio({ accion: data.id ? 'editar' : 'crear', entidad: 'Preoperacional', descripcion: `${res.placa || ''} · ${res.conductor_nombre || ''}`, empresa_id: res.empresa_id })
  return res
}

// Elimina una preoperacional (solo lo usa el superadministrador).
export async function deletePreoperacional(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('preoperacionales').delete().eq('id', id)
    if (error) throw error
  } else {
    lsSavePre(lsAllPre().filter((r) => String(r.id) !== String(id)))
  }
  registrarCambio({ accion: 'eliminar', entidad: 'Preoperacional', descripcion: `ID ${id}` })
}

// ¿Este documento corresponde a un conductor registrado y CON vehículo activo asignado?
// Se usa para el autoregistro del conductor desde la app.
export async function conductorRegistrable({ empresaId, documento }) {
  const doc = String(documento || '').trim()
  if (!doc) return { ok: false, motivo: 'sin-documento' }
  const conductores = await listConductores({ empresaId })
  const c = conductores.find((x) => String(x.documento || '').trim() === doc)
  if (!c) return { ok: false, motivo: 'no-ficha' }
  const vehiculos = await listVehiculos({ empresaId, estado: 'activo' })
  const tieneVehiculo = vehiculos.some((v) => (v.conductores_asignados || []).some((a) => String(a.id) === String(c.id)))
  if (!tieneVehiculo) return { ok: false, motivo: 'sin-vehiculo' }
  return { ok: true, conductor: c }
}

// ============ PREGUNTAS de la preoperacional (editables por empresa) ============
const LS_KEY_PREG = 'movtek_preop_preguntas'

export async function getPreguntasPreop(empresaId) {
  if (isSupabaseConfigured && empresaId) {
    try {
      const { data, error } = await supabase.from('empresas').select('preop_preguntas').eq('id', empresaId).single()
      if (!error) return normalizarPreguntas(data?.preop_preguntas)
    } catch {}
    return normalizarPreguntas()
  }
  try {
    const all = JSON.parse(localStorage.getItem(LS_KEY_PREG) || '{}')
    return normalizarPreguntas(all[empresaId])
  } catch { return normalizarPreguntas() }
}

export async function savePreguntasPreop(empresaId, preguntas) {
  const limpias = normalizarPreguntas(preguntas)
  if (isSupabaseConfigured && empresaId) {
    const { error } = await supabase.from('empresas').update({ preop_preguntas: limpias }).eq('id', empresaId)
    if (error) throw error
  } else {
    try {
      const all = JSON.parse(localStorage.getItem(LS_KEY_PREG) || '{}')
      all[empresaId] = limpias
      localStorage.setItem(LS_KEY_PREG, JSON.stringify(all))
    } catch {}
  }
  registrarCambio({ accion: 'editar', entidad: 'Preguntas preoperacional', descripcion: `${limpias.length} preguntas`, empresa_id: empresaId })
  return limpias
}

// ================= MÓDULO: PLAN DE RODAMIENTO (CRONOGRAMA DE RUTAS) =================
// Formato oficial: cada registro = un SERVICIO/recorrido con fecha, placa, conductor,
// descripción (Ingreso/Salida/Traslado), horas, ruta, origen, destino, empresa cliente, clase.
const LS_KEY_ROD = 'movtek_rodamiento'
function lsAllR() { try { return JSON.parse(localStorage.getItem(LS_KEY_ROD) || '[]') } catch { return [] } }
function lsSaveR(rows) { try { localStorage.setItem(LS_KEY_ROD, JSON.stringify(rows)) } catch {} }

// Distancia en metros entre dos puntos {lat,lng} (fórmula de Haversine).
export function distanciaMetros(a, b) {
  if (!a || !b) return 0
  const R = 6371000, rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

// Suma la distancia de un recorrido (array de {lat,lng}) y la devuelve en km (1 decimal). '' si no hay suficiente.
export function distanciaGps(puntos) {
  if (!Array.isArray(puntos) || puntos.length < 2) return ''
  let m = 0
  for (let i = 1; i < puntos.length; i++) m += distanciaMetros(puntos[i - 1], puntos[i])
  return Math.round(m / 100) / 10   // km con 1 decimal
}

// Cuenta las "paradas" de un recorrido GPS (array de {lat,lng,t}): tramos en los que el
// vehículo se quedó dentro de ~40 m durante al menos 2 minutos. Sirve de estimación para
// la ficha del servicio (no cuenta el arranque ni el final como parada).
export function paradasGps(puntos) {
  if (!Array.isArray(puntos) || puntos.length < 3) return 0
  const RADIO = 40, MIN_MS = 120000
  let paradas = 0, i = 0
  while (i < puntos.length) {
    let j = i + 1
    while (j < puntos.length && distanciaMetros(puntos[i], puntos[j]) <= RADIO) j++
    const ini = Number(puntos[i]?.t), fin = Number(puntos[j - 1]?.t)
    if (j - 1 > i && Number.isFinite(ini) && Number.isFinite(fin) && (fin - ini) >= MIN_MS) paradas++
    i = Math.max(j, i + 1)
  }
  return paradas
}

// Enlace a Google Maps que dibuja el recorrido GPS (muestrea hasta ~20 puntos para
// no pasar el límite de la URL). '' si no hay recorrido suficiente.
export function enlaceRecorridoGoogle(puntos) {
  if (!Array.isArray(puntos) || puntos.length < 2) return ''
  const max = 20
  const step = Math.max(1, Math.ceil(puntos.length / max))
  const sel = []
  for (let i = 0; i < puntos.length; i += step) sel.push(puntos[i])
  const ult = puntos[puntos.length - 1]
  if (sel[sel.length - 1] !== ult) sel.push(ult)
  const path = sel
    .filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng))
    .map((p) => `${p.lat},${p.lng}`)
    .join('/')
  return path ? `https://www.google.com/maps/dir/${path}` : ''
}

// Kilómetros recorridos = odómetro final - odómetro inicial (vacío si no hay datos válidos o es negativo).
export function kmRecorrido(ini, fin) {
  const a = Number(ini), b = Number(fin)
  if (!Number.isFinite(a) || !Number.isFinite(b) || String(ini).trim() === '' || String(fin).trim() === '') return ''
  const d = b - a
  return d >= 0 ? d : ''
}

// Calcula el tiempo HH:MM entre dos horas "HH:MM".
export function tiempoRecorrido(ini, fin) {
  if (!ini || !fin) return ''
  const [h1, m1] = String(ini).split(':').map(Number)
  const [h2, m2] = String(fin).split(':').map(Number)
  if ([h1, m1, h2, m2].some((x) => Number.isNaN(x))) return ''
  let min = (h2 * 60 + m2) - (h1 * 60 + m1)
  if (min < 0) min += 24 * 60
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

export async function listRodamiento({ empresaId = null, desde = '', hasta = '', vehiculoId = '', placa = '', conductorId = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('rodamiento').select('*').order('fecha', { ascending: true })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId)
    if (placa) q = q.ilike('placa', `%${placa}%`)
    if (conductorId) q = q.eq('conductor_id', conductorId)
    if (desde) q = q.gte('fecha', desde)
    if (hasta) q = q.lte('fecha', hasta)
    const { data, error } = await q
    if (error) throw error
    return data
  }
  let rows = lsAllR()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (vehiculoId) rows = rows.filter((r) => String(r.vehiculo_id) === String(vehiculoId))
  if (placa) rows = rows.filter((r) => (r.placa || '').toLowerCase().includes(placa.toLowerCase()))
  if (conductorId) rows = rows.filter((r) => String(r.conductor_id) === String(conductorId))
  if (desde) rows = rows.filter((r) => (r.fecha || '') >= desde)
  if (hasta) rows = rows.filter((r) => (r.fecha || '') <= hasta)
  return rows.sort((a, b) => (a.fecha + (a.hora_inicial || '')).localeCompare(b.fecha + (b.hora_inicial || '')))
}

// Guarda un servicio del cronograma (insertar o actualizar por id).
export async function saveRodamiento(data) {
  // Campo interno de la UI (no es columna): lo quitamos antes de guardar.
  const { _repro_origen, ...limpio } = data
  const payload = { ...limpio, tiempo: limpio.tiempo || tiempoRecorrido(limpio.hora_inicial, limpio.hora_final) }
  if (isSupabaseConfigured) {
    // Si alguna columna "nueva" (reprograma_de, km_*) aún no existe en la base, reintenta sin ellas (tolerante).
    const faltaCol = (e) => /does not exist|schema cache|PGRST204|42703/i.test((e?.message || '') + ' ' + (e?.code || ''))
    // Se usa .select() (lista) en vez de .single(): cuando RLS filtra el RETURNING de un
    // UPDATE, .single() lanzaba "Cannot coerce the result to a single JSON object" aunque
    // el cambio sí se aplicara. Más abajo se verifica el resultado releyendo la fila.
    const run = async (p) => {
      if (p.id) { const { id, created_at, ...rest } = p; return supabase.from('rodamiento').update(nulls(rest)).eq('id', id).select() }
      const { id, ...ins } = p; return supabase.from('rodamiento').insert(nulls(ins)).select()
    }
    let { data: d, error } = await run(payload)
    const OPC = ['reprograma_de', 'km_inicial', 'km_final', 'km_recorrido', 'recorrido_gps', 'km_gps', 'fuec_id', 'auto', 'retorno_de', 'pos_actual']
    if (error && faltaCol(error) && OPC.some((c) => c in payload)) {
      const sinCol = { ...payload }; OPC.forEach((c) => delete sinCol[c])
      ;({ data: d, error } = await run(sinCol))
    }
    if (error) throw error
    const row = Array.isArray(d) ? d[0] : d
    // UPDATE que no devolvió fila: puede ser que RLS solo ocultó el RETURNING (el cambio sí
    // se hizo) o que la base rechazó el cambio. Se relee la fila para distinguirlo.
    if (payload.id && !row) {
      const { data: fresh } = await supabase.from('rodamiento').select('*').eq('id', payload.id).maybeSingle()
      const aplicado = fresh && (payload.estado == null || fresh.estado === payload.estado)
        && (payload.hora_inicio == null || (fresh.hora_inicio || '') === (payload.hora_inicio || ''))
        && (payload.hora_final == null || (fresh.hora_final || '') === (payload.hora_final || ''))
      if (aplicado) return fresh
      throw new Error('La base de datos no aplicó el cambio en esta ruta (permiso insuficiente o la ruta ya no existe).')
    }
    return row
  }
  const rows = lsAllR()
  if (payload.id) { const i = rows.findIndex((r) => String(r.id) === String(payload.id)); if (i >= 0) rows[i] = { ...rows[i], ...payload }; lsSaveR(rows); return rows[i] || payload }
  payload.id = newId(); rows.push(payload); lsSaveR(rows); return payload
}

export async function deleteRodamiento(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('rodamiento').delete().eq('id', id); if (error) throw error; return }
  lsSaveR(lsAllR().filter((r) => String(r.id) !== String(id)))
}

// SEGUIMIENTO EN VIVO -------------------------------------------------------
// Guarda la última posición de una ruta en curso (ligero: solo pos_actual).
// Se llama cada ~15 s desde la app del conductor. Nunca lanza error.
export async function actualizarPosicionRuta(id, { lat, lng } = {}) {
  if (!id || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return
  const pos = { lat: +Number(lat).toFixed(6), lng: +Number(lng).toFixed(6), t: new Date().toISOString() }
  if (isSupabaseConfigured) {
    try { await supabase.from('rodamiento').update({ pos_actual: pos }).eq('id', id) } catch { /* noop */ }
    return
  }
  try { const rows = lsAllR(); const i = rows.findIndex((r) => String(r.id) === String(id)); if (i >= 0) { rows[i].pos_actual = pos; lsSaveR(rows) } } catch { /* noop */ }
}

// Última posición de UNA ruta (para el "en vivo" dentro del detalle). { lat, lng, t } o null.
export async function posicionRuta(id) {
  if (!id) return null
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('rodamiento').select('pos_actual,estado').eq('id', id).maybeSingle()
    return data?.pos_actual || null
  }
  const r = lsAllR().find((x) => String(x.id) === String(id))
  return r?.pos_actual || null
}

// Rutas EN CURSO ahora mismo (para el mapa "En vivo").
export async function listRutasEnVivo({ empresaId = null } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('rodamiento').select('*').eq('estado', 'en_curso')
    if (empresaId) q = q.eq('empresa_id', empresaId)
    const { data, error } = await q
    if (error) throw error
    return data || []
  }
  return lsAllR().filter((r) => r.estado === 'en_curso' && (!empresaId || r.empresa_id === empresaId))
}

// ---- Festivos de Colombia (Ley 51 de 1983 "Emiliani") ----
function _pascua(anio) {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(anio, mes - 1, dia)
}
const _isoD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const _addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
// Traslada al lunes siguiente (si ya es lunes, se queda).
const _aLunes = (d) => { const x = new Date(d); const g = x.getDay(); if (g !== 1) x.setDate(x.getDate() + ((8 - g) % 7)); return x }

const _festCache = {}
export function festivosColombia(anio) {
  if (_festCache[anio]) return _festCache[anio]
  const p2 = (x) => String(x).padStart(2, '0')
  const fijos = [[1, 1], [5, 1], [7, 20], [8, 7], [12, 8], [12, 25]].map(([m, d]) => `${anio}-${p2(m)}-${p2(d)}`)
  // Festivos que se trasladan al lunes siguiente (Emiliani).
  const emiliani = [[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]]
    .map(([m, d]) => _isoD(_aLunes(new Date(anio, m - 1, d))))
  const pas = _pascua(anio)
  const basadosPascua = [
    _isoD(_addD(pas, -3)),                 // Jueves Santo
    _isoD(_addD(pas, -2)),                 // Viernes Santo
    _isoD(_aLunes(_addD(pas, 39))),        // Ascensión
    _isoD(_aLunes(_addD(pas, 60))),        // Corpus Christi
    _isoD(_aLunes(_addD(pas, 68))),        // Sagrado Corazón
  ]
  const set = new Set([...fijos, ...emiliani, ...basadosPascua])
  _festCache[anio] = set
  return set
}
export function esFestivoColombia(iso) {
  if (!iso) return false
  const anio = Number(String(iso).slice(0, 4))
  if (!anio) return false
  return festivosColombia(anio).has(String(iso).slice(0, 10))
}

// ¿El texto menciona un "Área metropolitana"? (sin importar tildes ni mayúsculas)
export function esAreaMetropolitana(txt) {
  const n = (txt || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return n.includes('area metropolitana')
}

// Genera las rutas del plan de rodamiento a partir de un FUEC, según el patrón de
// días del contrato maestro (clientes_maestros) y respetando los vehículos excluidos.
// No duplica días ya generados para ese FUEC. Devuelve un resumen.
// Crea UNA sola ruta para el FUEC en su FECHA DE INICIO (vigencia_inicio).
// No requiere configurar "rodamiento automático" ni días en el contrato: sirve para
// que todo FUEC muestre su ruta en el plan; las demás se agregan con "+ Servicio".
// Idempotente: si ya hay una ruta de este FUEC en esa fecha, no la duplica.
export async function crearRutaInicioFuec(fuec, { vehiculo = null } = {}) {
  const res = { creadas: 0, duplicadas: 0, errores: 0, ultimoError: '' }
  if (!fuec || !fuec.vigencia_inicio) return res
  const iso = fuec.vigencia_inicio
  let veh = vehiculo
  if (!veh && fuec.vehiculo_id) veh = await getVehiculo(fuec.vehiculo_id).catch(() => null)
  const existentes = await listRodamiento({ empresaId: fuec.empresa_id, desde: iso, hasta: iso }).catch(() => [])
  if (existentes.some((r) => String(r.fuec_id) === String(fuec.id))) { res.duplicadas = 1; return res }
  const itin = (fuec.itinerarios || [])[0] || {}
  const origen = itin.ciudad_origen || ''
  const destino = itin.ciudad_destino || ''
  const cond = (fuec.conductores || [])[0] || {}
  const fila = {
    empresa_id: fuec.empresa_id, fecha: iso, placa: fuec.placa || veh?.placa || '',
    vehiculo_id: fuec.vehiculo_id || veh?.id || null,
    conductor_id: cond.id || null, conductor_nombre: cond.nombre || '',
    ruta: (origen && destino) ? `${origen} - ${destino}` : (fuec.origen_destino || ''),
    origen, destino, empresa_cliente: fuec.contratante_nombre || '', descripcion: '',
    tipo: 'fijo', estado: 'programado', fuec_id: fuec.id, auto: true,
  }
  try {
    await saveRodamiento(fila); res.creadas = 1
    // Avisa al conductor que tiene una ruta nueva (push + correo). No bloquea.
    if (fila.conductor_id) {
      notificarRutaNueva({ conductorId: fila.conductor_id, empresaId: fila.empresa_id, cantidad: 1, fecha: fila.fecha }).catch(() => {})
    }
  }
  catch (e) { res.errores = 1; res.ultimoError = e?.message || String(e) }
  return res
}

export async function generarRodamientoDesdeFuec(fuec, { cliente = null, vehiculo = null, desde = '', hasta = '' } = {}) {
  const res = { creadas: 0, noLaborables: 0, festivos: 0, duplicadas: 0, excluido: false, sinPatron: false }
  if (!fuec || !fuec.vigencia_inicio || !fuec.vigencia_fin) return res
  // Ventana opcional: limita la generación a [desde, hasta] dentro de la vigencia del FUEC
  // (se usa en la generación automática diaria para no recorrer toda la vigencia cada día).
  const loIni = (desde && desde > fuec.vigencia_inicio) ? desde : fuec.vigencia_inicio
  const loFin = (hasta && hasta < fuec.vigencia_fin) ? hasta : fuec.vigencia_fin
  if (loIni > loFin) return res
  // Vehículo excluido → no genera.
  let veh = vehiculo
  if (!veh && fuec.vehiculo_id) veh = await getVehiculo(fuec.vehiculo_id).catch(() => null)
  if (veh && veh.excluir_rodamiento_auto) { res.excluido = true; return res }
  // Contrato maestro → patrón de días.
  let cli = cliente
  if (!cli && fuec.cliente_id) cli = await getCliente(fuec.cliente_id).catch(() => null)
  const dias = Array.isArray(cli?.dias_operacion) ? cli.dias_operacion.map(Number) : []
  // Si el contrato define un patrón (rodamiento_auto + días), se respeta.
  // Si NO, se asume TODOS los días: así todo FUEC de varios días sube su ruta cada día.
  const tienePatron = !!(cli && cli.rodamiento_auto && dias.length)
  const diasEfectivos = tienePatron ? dias : [0, 1, 2, 3, 4, 5, 6]
  const trabajaFestivos = tienePatron ? !!cli.trabaja_festivos : true

  const itin = (fuec.itinerarios || [])[0] || {}
  const origen = itin.ciudad_origen || ''
  const destino = itin.ciudad_destino || ''
  const empresaCliente = fuec.contratante_nombre || nombreMostrar(cli) || ''
  const placa = fuec.placa || veh?.placa || ''
  const cond = (fuec.conductores || [])[0] || {}

  // Días ya generados para este FUEC (para no duplicar).
  const existentes = await listRodamiento({ empresaId: fuec.empresa_id, desde: loIni, hasta: loFin }).catch(() => [])
  const yaFuec = new Set(existentes.filter((r) => String(r.fuec_id) === String(fuec.id)).map((r) => r.fecha))

  const nuevos = []
  let d = new Date(loIni + 'T12:00:00')
  const fin = new Date(loFin + 'T12:00:00')
  let guard = 0
  while (d <= fin && guard < 800) {
    guard++
    const iso = fechaLocalISO(d)
    const dow = d.getDay() // 0 Dom .. 6 Sáb
    if (!diasEfectivos.includes(dow)) res.noLaborables++
    else if (!trabajaFestivos && esFestivoColombia(iso)) res.festivos++
    else if (yaFuec.has(iso)) res.duplicadas++
    else {
      nuevos.push({
        empresa_id: fuec.empresa_id, fecha: iso, placa, vehiculo_id: fuec.vehiculo_id || veh?.id || null,
        conductor_id: cond.id || null, conductor_nombre: cond.nombre || '',
        ruta: (origen && destino) ? `${origen} - ${destino}` : (fuec.origen_destino || ''),
        origen, destino, empresa_cliente: empresaCliente, descripcion: '',
        tipo: 'fijo', estado: 'programado', fuec_id: fuec.id, auto: true,
      })
    }
    d = _addD(d, 1)
  }
  for (const r of nuevos) {
    try { await saveRodamiento(r); res.creadas++ }
    catch (e) { res.errores = (res.errores || 0) + 1; res.ultimoError = e?.message || String(e) }
  }
  return res
}

// Generación AUTOMÁTICA diaria: recorre los FUEC vigentes de la empresa y crea las rutas
// que falten para una ventana móvil [hoy, hoy+dias]. Es idempotente (no duplica) y solo
// actúa sobre contratos maestros con "rodamiento_auto" activado y vehículos no excluidos.
// Pensada para correr una vez al día (al abrir la plataforma) o desde un botón manual.
export async function generarRodamientoAutomatico({ empresaId = null, dias = 14 } = {}) {
  const tot = { fuecs: 0, creadas: 0, duplicadas: 0, excluidos: 0, sinPatron: 0 }
  const hoy = fechaLocalISO()
  const hasta = fechaLocalISO(_addD(new Date(hoy + 'T12:00:00'), Math.max(0, dias)))
  const fuecs = await listFuec({ empresaId }).catch(() => [])
  const cacheCli = {}, cacheVeh = {}
  for (const f of fuecs) {
    if (!f.vigencia_inicio || !f.vigencia_fin) continue
    if (f.vigencia_fin < hoy || f.vigencia_inicio > hasta) continue   // fuera de la ventana [hoy, hasta]
    let cli = f.cliente_id ? cacheCli[f.cliente_id] : null
    if (f.cliente_id && cacheCli[f.cliente_id] === undefined) { cli = await getCliente(f.cliente_id).catch(() => null); cacheCli[f.cliente_id] = cli }
    let veh = f.vehiculo_id ? cacheVeh[f.vehiculo_id] : null
    if (f.vehiculo_id && cacheVeh[f.vehiculo_id] === undefined) { veh = await getVehiculo(f.vehiculo_id).catch(() => null); cacheVeh[f.vehiculo_id] = veh }
    const r = await generarRodamientoDesdeFuec(f, { cliente: cli || null, vehiculo: veh || null, desde: hoy, hasta }).catch(() => null)
    if (!r) continue
    tot.fuecs++
    tot.creadas += r.creadas; tot.duplicadas += r.duplicadas
    if (r.excluido) tot.excluidos++
    if (r.sinPatron) tot.sinPatron++
  }
  return tot
}

// Genera la ruta de REGRESO de un servicio (mismo día). Normalmente invierte
// origen/destino; pero si el destino es un Área Metropolitana, mantiene el mismo
// inicio (ciudad) y destino (área metropolitana), igual que la ida.
// No duplica: si ya existe un regreso de este servicio, no crea otro.
export async function generarRetorno(servicio, { fecha = null } = {}) {
  if (!servicio || !servicio.id) return null
  const fechaReg = fecha || servicio.fecha
  const existentes = await listRodamiento({ empresaId: servicio.empresa_id, desde: fechaReg, hasta: fechaReg }).catch(() => [])
  // No duplica: si ya existe un regreso de este servicio en esa fecha, no crea otro.
  if (existentes.some((r) => String(r.retorno_de) === String(servicio.id))) return null
  // Si el regreso es en OTRO día y ese día ya tiene una ruta PROGRAMADA (no iniciada)
  // del mismo FUEC/vehículo, se elimina para reemplazarla por la de regreso.
  if (fechaReg !== servicio.fecha) {
    const aReemplazar = existentes.filter((r) =>
      String(r.id) !== String(servicio.id)
      && !r.retorno_de
      && (r.estado === 'programado' || !r.estado)
      && !(r.hora_inicio && String(r.hora_inicio).trim())
      && (servicio.fuec_id ? String(r.fuec_id) === String(servicio.fuec_id) : String(r.vehiculo_id) === String(servicio.vehiculo_id))
    )
    for (const r of aReemplazar) { await deleteRodamiento(r.id).catch(() => {}) }
  }
  const metro = esAreaMetropolitana(servicio.destino) || esAreaMetropolitana(servicio.origen)
  const origen = metro ? (servicio.origen || '') : (servicio.destino || '')
  const destino = metro ? (servicio.destino || '') : (servicio.origen || '')
  const nuevo = {
    empresa_id: servicio.empresa_id, fecha: fechaReg,
    placa: servicio.placa || '', vehiculo_id: servicio.vehiculo_id || null,
    conductor_id: servicio.conductor_id || null, conductor_nombre: servicio.conductor_nombre || '',
    ruta: (origen && destino) ? `${origen} - ${destino} (regreso)` : `${servicio.ruta || 'Servicio'} (regreso)`,
    origen, destino, empresa_cliente: servicio.empresa_cliente || '',
    descripcion: servicio.descripcion || '', clase: servicio.clase || '',
    tipo: servicio.tipo || 'fijo', estado: 'programado',
    fuec_id: servicio.fuec_id || null, auto: !!servicio.auto, retorno_de: servicio.id,
  }
  // Si falla el guardado se propaga el error (para poder avisar); el dedup devuelve null.
  return await saveRodamiento(nuevo)
}

// ---- Rutas maestras (plantillas de ruta con datos fijos) ----
const LS_KEY_RM = 'movtek_rutas_maestras'
function lsAllRM() { try { return JSON.parse(localStorage.getItem(LS_KEY_RM) || '[]') } catch { return [] } }
function lsSaveRM(rows) { try { localStorage.setItem(LS_KEY_RM, JSON.stringify(rows)) } catch {} }

export async function listRutasMaestras({ empresaId = null } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('rutas_maestras').select('*').order('nombre', { ascending: true })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    const { data, error } = await q
    if (error) throw error
    return data
  }
  let rows = lsAllRM()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  return rows.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''))
}

export async function saveRutaMaestra(data) {
  const payload = { ...data }
  if (isSupabaseConfigured) {
    if (payload.id) {
      const { id, created_at, ...rest } = payload
      const { data: d, error } = await supabase.from('rutas_maestras').update(nulls(rest)).eq('id', id).select().single()
      if (error) throw error; return d
    }
    delete payload.id
    const { data: d, error } = await supabase.from('rutas_maestras').insert(nulls(payload)).select().single()
    if (error) throw error; return d
  }
  const rows = lsAllRM()
  if (payload.id) { const i = rows.findIndex((r) => String(r.id) === String(payload.id)); if (i >= 0) rows[i] = { ...rows[i], ...payload }; lsSaveRM(rows); return rows[i] || payload }
  payload.id = newId(); rows.push(payload); lsSaveRM(rows); return payload
}

export async function deleteRutaMaestra(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('rutas_maestras').delete().eq('id', id); if (error) throw error; return }
  lsSaveRM(lsAllRM().filter((r) => String(r.id) !== String(id)))
}

export const DESCRIPCIONES_ROD = ['Ingreso Personal', 'Salida Personal', 'Traslado']

// Avisa por push a un conductor que le asignaron ruta(s) nueva(s). No falla si algo sale mal.
export async function notificarRutaNueva({ conductorId, empresaId, cantidad = 1, fecha = '' }) {
  if (!isSupabaseConfigured || !conductorId) return
  const n = Number(cantidad) || 1
  try {
    // Aviso por push a la app del conductor.
    await supabase.functions.invoke('notificar-ruta', {
      body: { conductor_id: conductorId, empresa_id: empresaId, cantidad, fecha },
    })
  } catch {}
  try {
    // Aviso por correo al conductor.
    await supabase.functions.invoke('notificar-correo', {
      body: {
        empresa_id: empresaId, conductor_id: conductorId, enlace: '/app',
        asunto: n > 1 ? `${n} rutas nuevas` : 'Nueva ruta asignada',
        titulo: n > 1 ? `Te asignaron ${n} rutas` : 'Te asignaron una ruta',
        cuerpo: `Te asignaron ${n} ruta${n > 1 ? 's' : ''}${fecha ? ` para el ${fecha}` : ''}. Abre la app para verla.`,
      },
    })
  } catch {}
}

// Avisa por push a los usuarios de MANTENIMIENTO de la empresa que hay un
// mantenimiento nuevo. No falla si algo sale mal.
export async function notificarMantenimientoNuevo({ empresaId, placa = '', tipo = '', descripcion = '', fecha = '' }) {
  if (!isSupabaseConfigured || !empresaId) return
  const detalle = [placa, tipo].filter(Boolean).join(' · ')
  try {
    // Aviso por push a la app.
    await supabase.functions.invoke('notificar-mantenimiento', {
      body: { empresa_id: empresaId, placa, tipo, descripcion, fecha },
    })
  } catch {}
  try {
    // Aviso por correo al personal de mantenimiento.
    await supabase.functions.invoke('notificar-correo', {
      body: {
        empresa_id: empresaId, roles: ['mantenimiento'], enlace: '/mantenimiento',
        asunto: 'Nuevo mantenimiento', titulo: 'Tienes un mantenimiento nuevo',
        cuerpo: `${detalle ? detalle + '. ' : ''}${descripcion ? descripcion + '. ' : ''}${fecha ? `Programado para el ${fecha}.` : ''}`.trim(),
      },
    })
  } catch {}
}

// Envía una notificación de PRUEBA a un conductor y devuelve el resultado
// (cuántos dispositivos la recibieron), para verificar que todo funciona.
export async function probarNotificacion({ conductorId, empresaId }) {
  if (!isSupabaseConfigured) return { ok: false, error: 'Modo demo: conecta Supabase.' }
  try {
    const { data, error } = await supabase.functions.invoke('notificar-ruta', {
      body: { conductor_id: conductorId, empresa_id: empresaId, cantidad: 1, fecha: '' },
    })
    if (error) return { ok: false, error: error.message || String(error) }
    return { ok: true, enviados: data?.enviados ?? 0, limpiados: data?.limpiados ?? 0 }
  } catch (e) { return { ok: false, error: String(e?.message || e) } }
}

// ================= MÓDULO: PLAN DE MANTENIMIENTO =================
// (A) Plan preventivo por vehículo (tareas con próximo por fecha/km).
// (B) Bitácora de mantenimientos realizados.
const LS_KEY_MP = 'movtek_mant_plan'
const LS_KEY_MR = 'movtek_mant_registro'
function lsAllMP() { try { return JSON.parse(localStorage.getItem(LS_KEY_MP) || '[]') } catch { return [] } }
function lsSaveMP(rows) { try { localStorage.setItem(LS_KEY_MP, JSON.stringify(rows)) } catch {} }
function lsAllMR() { try { return JSON.parse(localStorage.getItem(LS_KEY_MR) || '[]') } catch { return [] } }
function lsSaveMR(rows) { try { localStorage.setItem(LS_KEY_MR, JSON.stringify(rows)) } catch {} }

const sumarDias = (iso, dias) => {
  if (!iso || !dias) return ''
  const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + Number(dias))
  return d.toISOString().slice(0, 10)
}
// Calcula próximo mantenimiento a partir del último + intervalos.
export function calcularProximo(plan) {
  const proxima_fecha = plan.ultima_fecha && plan.cada_dias ? sumarDias(plan.ultima_fecha, plan.cada_dias) : (plan.proxima_fecha || '')
  const proximo_km = plan.ultimo_km && plan.cada_km ? (Number(plan.ultimo_km) + Number(plan.cada_km)) : (plan.proximo_km || '')
  return { proxima_fecha, proximo_km: proximo_km ? String(proximo_km) : '' }
}

export async function listMantPlan({ empresaId = null, vehiculoId = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('mantenimiento_plan').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId)
    const { data, error } = await q
    if (error) throw error
    return data
  }
  let rows = lsAllMP()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (vehiculoId) rows = rows.filter((r) => String(r.vehiculo_id) === String(vehiculoId))
  return rows
}

export async function saveMantPlan(data) {
  const payload = { ...data, ...calcularProximo(data) }
  if (isSupabaseConfigured) {
    // Tolerante: si falta una columna nueva (p. ej. 'historial_aplazos' antes de correr
    // el SQL) la omite y reintenta, para no romper el guardado.
    return await guardarFilaTolerante('mantenimiento_plan', payload)
  }
  const rows = lsAllMP()
  if (payload.id) { const i = rows.findIndex((r) => String(r.id) === String(payload.id)); if (i >= 0) rows[i] = { ...rows[i], ...payload }; lsSaveMP(rows); return rows[i] }
  payload.id = newId(); rows.unshift(payload); lsSaveMP(rows); return payload
}

export async function deleteMantPlan(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('mantenimiento_plan').delete().eq('id', id); if (error) throw error; return }
  lsSaveMP(lsAllMP().filter((r) => String(r.id) !== String(id)))
}

export async function listMantRegistro({ empresaId = null, vehiculoId = '', desde = '', hasta = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('mantenimiento_registro').select('*').order('fecha', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId)
    if (desde) q = q.gte('fecha', desde)
    if (hasta) q = q.lte('fecha', hasta)
    const { data, error } = await q
    if (error) throw error
    return data
  }
  let rows = lsAllMR()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (vehiculoId) rows = rows.filter((r) => String(r.vehiculo_id) === String(vehiculoId))
  if (desde) rows = rows.filter((r) => (r.fecha || '') >= desde)
  if (hasta) rows = rows.filter((r) => (r.fecha || '') <= hasta)
  return rows.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
}

// Guarda un mantenimiento realizado; si viene de un plan, actualiza su último y recalcula el próximo.
export async function saveMantRegistro(data) {
  const payload = { ...data }
  let res
  if (isSupabaseConfigured) {
    if (payload.id) {
      const { id, created_at, ...rest } = payload
      const { data: d, error } = await supabase.from('mantenimiento_registro').update(nulls(rest)).eq('id', id).select().single()
      if (error) throw error; res = d
    } else {
      delete payload.id
      const { data: d, error } = await supabase.from('mantenimiento_registro').insert(nulls(payload)).select().single()
      if (error) throw error; res = d
    }
  } else {
    const rows = lsAllMR()
    if (payload.id) { const i = rows.findIndex((r) => String(r.id) === String(payload.id)); if (i >= 0) rows[i] = { ...rows[i], ...payload }; res = rows[i] }
    else { payload.id = newId(); payload.created_at = new Date().toISOString(); rows.unshift(payload); res = payload }
    lsSaveMR(rows)
  }
  // Actualiza el plan asociado (último km/fecha → próximo).
  if (payload.plan_id) {
    try {
      const planes = await listMantPlan({})
      const plan = planes.find((p) => String(p.id) === String(payload.plan_id))
      if (plan) await saveMantPlan({ ...plan, ultima_fecha: payload.fecha || plan.ultima_fecha, ultimo_km: payload.km || plan.ultimo_km })
    } catch {}
  }
  return res
}

export async function deleteMantRegistro(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('mantenimiento_registro').delete().eq('id', id); if (error) throw error; return }
  lsSaveMR(lsAllMR().filter((r) => String(r.id) !== String(id)))
}

// Estado de un plan según fecha/km actual: 'vencido' | 'proximo' | 'ok'.
export function estadoMantenimiento(plan, kmActual = null, diasAviso = 15, kmAviso = 1000) {
  const hoy = new Date().toISOString().slice(0, 10)
  let venc = false, prox = false
  if (plan.proxima_fecha) {
    if (plan.proxima_fecha < hoy) venc = true
    else if (plan.proxima_fecha <= sumarDias(hoy, diasAviso)) prox = true
  }
  if (plan.proximo_km && kmActual != null && kmActual !== '') {
    const km = Number(kmActual), pk = Number(plan.proximo_km)
    if (km >= pk) venc = true
    else if (km >= pk - kmAviso) prox = true
  }
  return venc ? 'vencido' : prox ? 'proximo' : 'ok'
}

// ====== Listas personalizables por empresa (tipos de mantenimiento, turnos) ======
export const MANT_TIPOS_DEFAULT = ['Cambio de aceite', 'Filtros', 'Frenos', 'Llantas', 'Alineación y balanceo', 'Batería', 'Correas', 'Revisión general', 'Suspensión', 'Refrigeración', 'Otro']
export const ROD_TURNOS_DEFAULT = ['Mañana', 'Tarde', 'Noche', 'Todo el día']

const limpiarLista = (lista, def) => {
  const arr = Array.isArray(lista) ? lista.map((x) => String(x || '').trim()).filter(Boolean) : []
  // sin duplicados, conservando orden
  const out = []; for (const x of arr) if (!out.includes(x)) out.push(x)
  return out.length ? out : [...def]
}

async function getListaEmpresa(empresaId, columna, lsKey, def) {
  if (isSupabaseConfigured && empresaId) {
    try {
      const { data, error } = await supabase.from('empresas').select(columna).eq('id', empresaId).single()
      if (!error && Array.isArray(data?.[columna]) && data[columna].length) return limpiarLista(data[columna], def)
    } catch {}
    return [...def]
  }
  try { const all = JSON.parse(localStorage.getItem(lsKey) || '{}'); return limpiarLista(all[empresaId], def) } catch { return [...def] }
}
async function saveListaEmpresa(empresaId, columna, lsKey, lista, def, entidad) {
  const limpias = limpiarLista(lista, def)
  if (isSupabaseConfigured && empresaId) {
    const { error } = await supabase.from('empresas').update({ [columna]: limpias }).eq('id', empresaId)
    if (error) throw error
  } else {
    try { const all = JSON.parse(localStorage.getItem(lsKey) || '{}'); all[empresaId] = limpias; localStorage.setItem(lsKey, JSON.stringify(all)) } catch {}
  }
  registrarCambio({ accion: 'editar', entidad, descripcion: `${limpias.length} ítems`, empresa_id: empresaId })
  return limpias
}

export const getMantTipos = (empresaId) => getListaEmpresa(empresaId, 'mant_tipos', 'movtek_mant_tipos', MANT_TIPOS_DEFAULT)
export const saveMantTipos = (empresaId, lista) => saveListaEmpresa(empresaId, 'mant_tipos', 'movtek_mant_tipos', lista, MANT_TIPOS_DEFAULT, 'Tipos de mantenimiento')

// ====== Preguntas del formulario de mantenimiento (editables por empresa) ======
// 'when': 'P' (solo preventivo), 'C' (solo correctivo), '' o ausente (siempre).
// Sin sección de firmas (se quitó a propósito). La evidencia (foto/PDF) va aparte.
export const MANT_PREGUNTAS_DEFAULT = [
  { id: 'km', s: 'Equipo', t: '¿Kilometraje u horas de uso actuales?', type: 'text', ph: 'Ej. 85.400 km', opt: 1 },
  { id: 'check', s: 'Preventivo', t: '¿Qué actividades se realizaron?', type: 'multi', when: 'P',
    opts: ['Cambio de aceite', 'Cambio de filtros', 'Revisión de frenos', 'Revisión de llantas', 'Niveles de líquidos', 'Batería y sistema eléctrico', 'Suspensión y dirección', 'Luces y señales', 'Limpieza y lubricación', 'Otro'] },
  { id: 'rep', s: 'Preventivo', t: '¿Qué repuestos o insumos se usaron?', type: 'area', ph: 'Ej. 5 L aceite 15W40, filtro…', opt: 1, when: 'P' },
  { id: 'prox', s: 'Preventivo', t: '¿Cuándo toca el próximo mantenimiento?', type: 'text', ph: 'Fecha o kilometraje', opt: 1, when: 'P' },
  { id: 'falla', s: 'Correctivo', t: 'Describa la falla o novedad', type: 'area', ph: '¿Qué pasó? ¿Qué síntomas tenía?', when: 'C' },
  { id: 'causa', s: 'Correctivo', t: '¿Cuál fue la causa probable o raíz?', type: 'area', ph: 'Ej. desgaste por falta de revisión', when: 'C' },
  { id: 'trab', s: 'Correctivo', t: '¿Qué trabajo se realizó?', type: 'area', ph: 'Describa la reparación', when: 'C' },
  { id: 'rep2', s: 'Correctivo', t: '¿Qué repuestos se cambiaron?', type: 'area', ph: 'Ej. pastillas de freno', opt: 1, when: 'C' },
  { id: 'parada', s: 'Correctivo', t: '¿Cuánto tiempo estuvo parado el equipo?', type: 'text', ph: 'Ej. 2 días o 5 horas', opt: 1, when: 'C' },
  { id: 'cmo', s: 'Costos', t: '¿Costo de mano de obra?', type: 'text', ph: 'Ej. $150.000', opt: 1 },
  { id: 'crp', s: 'Costos', t: '¿Costo de repuestos e insumos?', type: 'text', ph: 'Ej. $320.000', opt: 1 },
  { id: 'iva', s: 'Costos', t: '¿Tiene IVA?', type: 'choice', opts: ['No', 'Sí'] },
  { id: 'ivav', s: 'Costos', t: '¿Valor del IVA?', type: 'text', ph: 'Ej. $89.300', opt: 1, soloSi: { id: 'iva', val: 'Sí' } },
  { id: 'ctot', s: 'Costos', t: '¿Costo total?', type: 'text', ph: 'Ej. $470.000', opt: 1 },
  { id: 'obs', s: 'Cierre', t: '¿Observaciones?', type: 'area', ph: 'Opcional', opt: 1 },
  { id: 'estado', s: 'Cierre', t: '¿En qué estado queda el equipo?', type: 'choice', opts: ['Operativo', 'En observación', 'Fuera de servicio'] },
]

export async function getMantPreguntas(empresaId) {
  if (isSupabaseConfigured && empresaId) {
    try {
      const { data } = await supabase.from('empresas').select('mant_preguntas').eq('id', empresaId).single()
      if (Array.isArray(data?.mant_preguntas) && data.mant_preguntas.length) return data.mant_preguntas
    } catch {}
    return [...MANT_PREGUNTAS_DEFAULT]
  }
  try { const all = JSON.parse(localStorage.getItem('movtek_mant_preguntas') || '{}'); const a = all[empresaId]; return (Array.isArray(a) && a.length) ? a : [...MANT_PREGUNTAS_DEFAULT] } catch { return [...MANT_PREGUNTAS_DEFAULT] }
}

// ====== Hoja de vida del vehículo: documentos + aprobación + bitácora ======
export const TIPOS_DOC_VEHICULO = [
  { tipo: 'tarjeta_propiedad', label: 'Tarjeta de propiedad', formato: 'pdf', vence: false },
  { tipo: 'tarjeta_operacion', label: 'Tarjeta de operación', formato: 'pdf', vence: true },
  { tipo: 'soat', label: 'SOAT', formato: 'pdf', vence: true },
  { tipo: 'tecnomecanica', label: 'Tecnomecánica', formato: 'pdf', vence: true },
  { tipo: 'poliza', label: 'Pólizas (RCC/RCE)', formato: 'pdf', vence: true },
  { tipo: 'contrato_vinculacion', label: 'Contrato de vinculación', formato: 'pdf', vence: false },
  { tipo: 'convenio_colaboracion', label: 'Convenio de colaboración', formato: 'pdf', vence: true },
  { tipo: 'preventiva', label: 'Preventiva (mantenimiento)', formato: 'libre', vence: false },
  { tipo: 'foto', label: 'Foto del vehículo', formato: 'libre', vence: false },
]
export const docTipoLabel = (t) => (TIPOS_DOC_VEHICULO.find((x) => x.tipo === t) || {}).label || t
// Columna de vencimiento del vehículo que alimenta Reportes, por tipo de documento.
const VENC_COL_DOC = { soat: 'fecha_venc_soat', tecnomecanica: 'fecha_venc_tecnomecanica', tarjeta_operacion: 'fecha_venc_toperacion', poliza: 'fecha_venc_rcc_rce' }

const LS_KEY_DOC = 'movtek_veh_docs'
const lsDocs = () => { try { return JSON.parse(localStorage.getItem(LS_KEY_DOC) || '[]') } catch { return [] } }
const lsSaveDocs = (r) => { try { localStorage.setItem(LS_KEY_DOC, JSON.stringify(r)) } catch {} }

export async function listDocsVehiculo({ empresaId = null, vehiculoId = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('vehiculo_documentos').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId)
    const { data, error } = await q; if (error) throw error; return data || []
  }
  let r = lsDocs(); if (empresaId) r = r.filter((d) => d.empresa_id === empresaId); if (vehiculoId) r = r.filter((d) => String(d.vehiculo_id) === String(vehiculoId)); return r
}

export async function listDocsPendientes({ empresaId = null } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('vehiculo_documentos').select('*').eq('estado', 'pendiente').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    const { data, error } = await q; if (error) throw error; return data || []
  }
  return lsDocs().filter((d) => d.estado === 'pendiente' && (!empresaId || d.empresa_id === empresaId))
}

// Documentos de un conjunto de vehículos (para que propietario/conductor vean los suyos y su estado).
export async function listDocsDeVehiculos({ empresaId = null, vehiculoIds = [] } = {}) {
  const ids = new Set((vehiculoIds || []).map(String))
  const todos = await listDocsVehiculo({ empresaId })
  return todos.filter((d) => ids.has(String(d.vehiculo_id)))
}

export async function crearDocVehiculo(data) {
  const payload = { ...data }
  if (isSupabaseConfigured) {
    delete payload.id
    const { data: d, error } = await supabase.from('vehiculo_documentos').insert(nulls(payload)).select().single()
    if (error) throw error
    if (d.estado === 'aprobado') await aprobarDocVehiculo(d, d.revisado_por || d.subido_por || '')
    else if (d.estado === 'pendiente' && d.empresa_id) {
      // Aviso por correo a quienes revisan (admin de empresa y operativo).
      try {
        await supabase.functions.invoke('notificar-correo', {
          body: {
            empresa_id: d.empresa_id, roles: ['admin_empresa', 'operativo'], enlace: '/vehiculos',
            asunto: 'Documento por revisar',
            titulo: 'Hay un documento nuevo por aprobar',
            cuerpo: `${[d.placa, docTipoLabel(d.tipo)].filter(Boolean).join(' · ')}${d.subido_por ? `, subido por ${d.subido_por}` : ''}. Revísalo en Vehículos.`,
          },
        })
      } catch {}
    }
    return d
  }
  const rows = lsDocs(); payload.id = newId(); payload.created_at = new Date().toISOString(); rows.unshift(payload); lsSaveDocs(rows)
  if (payload.estado === 'aprobado') await aprobarDocVehiculo(payload, payload.subido_por || '')
  return payload
}

export async function aprobarDocVehiculo(doc, revisor = '') {
  const ahora = new Date().toISOString()
  if (isSupabaseConfigured) {
    // Quita la vigencia al anterior del mismo tipo (queda en el historial).
    await supabase.from('vehiculo_documentos').update({ vigente: false }).eq('vehiculo_id', doc.vehiculo_id).eq('tipo', doc.tipo).eq('vigente', true)
    await supabase.from('vehiculo_documentos').update({ estado: 'aprobado', vigente: true, revisado_por: revisor, fecha_revision: ahora, motivo_rechazo: null, vence: doc.vence || null }).eq('id', doc.id)
    const col = VENC_COL_DOC[doc.tipo]
    if (col && doc.vence) await supabase.from('vehiculos').update({ [col]: doc.vence }).eq('id', doc.vehiculo_id).then(() => {}, () => {})
    return
  }
  const rows = lsDocs().map((d) => {
    if (String(d.vehiculo_id) === String(doc.vehiculo_id) && d.tipo === doc.tipo && d.vigente) return { ...d, vigente: false }
    if (String(d.id) === String(doc.id)) return { ...d, estado: 'aprobado', vigente: true, revisado_por: revisor, fecha_revision: ahora, motivo_rechazo: null }
    return d
  })
  lsSaveDocs(rows)
}

export async function rechazarDocVehiculo(doc, motivo = '', revisor = '') {
  const ahora = new Date().toISOString()
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('vehiculo_documentos').update({ estado: 'rechazado', vigente: false, motivo_rechazo: motivo, revisado_por: revisor, fecha_revision: ahora }).eq('id', doc.id)
    if (error) throw error; return
  }
  lsSaveDocs(lsDocs().map((d) => String(d.id) === String(doc.id) ? { ...d, estado: 'rechazado', vigente: false, motivo_rechazo: motivo, revisado_por: revisor, fecha_revision: ahora } : d))
}

export async function deleteDocVehiculo(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('vehiculo_documentos').delete().eq('id', id); if (error) throw error; return }
  lsSaveDocs(lsDocs().filter((d) => String(d.id) !== String(id)))
}

// ================= DOCUMENTOS DE ENTIDADES (cliente / transportadora / conductor) =================
// Mismo flujo que los documentos del vehículo (subir → pendiente → aprobar/rechazar),
// pero genérico para cualquier entidad. Tabla: entidad_documentos.
export const TIPOS_DOC_CLIENTE = [
  { tipo: 'contrato', label: 'Contrato', formato: 'pdf', vence: true },
]
export const TIPOS_DOC_TRANSPORTADORA = [
  { tipo: 'camara_comercio', label: 'Cámara de comercio', formato: 'pdf', vence: true },
  { tipo: 'rut', label: 'RUT', formato: 'pdf', vence: false },
  { tipo: 'habilitacion', label: 'Habilitación', formato: 'pdf', vence: true },
  { tipo: 'cedula_rep_legal', label: 'Cédula del representante legal', formato: 'pdf', vence: false },
]
export const TIPOS_DOC_CONDUCTOR = [
  { tipo: 'hoja_vida', label: 'Hoja de vida', formato: 'pdf', vence: false },
  { tipo: 'cedula', label: 'Cédula', formato: 'pdf', vence: false },
  { tipo: 'licencia', label: 'Licencia de conducción', formato: 'pdf', vence: true },
  { tipo: 'seguridad_social', label: 'Seguridad social', formato: 'pdf', vence: true },
]
const TIPOS_DOC_POR_ENTIDAD = { cliente: TIPOS_DOC_CLIENTE, transportadora: TIPOS_DOC_TRANSPORTADORA, conductor: TIPOS_DOC_CONDUCTOR }
export const tiposDocEntidad = (entidad) => TIPOS_DOC_POR_ENTIDAD[entidad] || []
export const docTipoLabelEntidad = (entidad, tipo) => (tiposDocEntidad(entidad).find((x) => x.tipo === tipo) || {}).label || tipo

const LS_KEY_EDOC = 'movtek_ent_docs'
const lsEDocs = () => { try { return JSON.parse(localStorage.getItem(LS_KEY_EDOC) || '[]') } catch { return [] } }
const lsSaveEDocs = (r) => { try { localStorage.setItem(LS_KEY_EDOC, JSON.stringify(r)) } catch {} }

export async function listDocsEntidad({ empresaId = null, entidad = '', entidadId = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('entidad_documentos').select('*').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (entidad) q = q.eq('entidad', entidad)
    if (entidadId) q = q.eq('entidad_id', entidadId)
    const { data, error } = await q; if (error) throw error; return data || []
  }
  let r = lsEDocs()
  if (empresaId) r = r.filter((d) => d.empresa_id === empresaId)
  if (entidad) r = r.filter((d) => d.entidad === entidad)
  if (entidadId) r = r.filter((d) => String(d.entidad_id) === String(entidadId))
  return r
}

// Documentos de entidad PENDIENTES de revisión (para la cola del administrador).
export async function listDocsEntidadPendientes({ empresaId = null, entidad = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('entidad_documentos').select('*').eq('estado', 'pendiente').order('created_at', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (entidad) q = q.eq('entidad', entidad)
    const { data, error } = await q; if (error) throw error; return data || []
  }
  return lsEDocs().filter((d) => d.estado === 'pendiente' && (!empresaId || d.empresa_id === empresaId) && (!entidad || d.entidad === entidad))
}

export async function crearDocEntidad(data) {
  const payload = { ...data }
  if (isSupabaseConfigured) {
    delete payload.id
    const { data: d, error } = await supabase.from('entidad_documentos').insert(nulls(payload)).select().single()
    if (error) throw error
    if (d.estado === 'aprobado') await aprobarDocEntidad(d, d.revisado_por || d.subido_por || '')
    else if (d.estado === 'pendiente' && d.empresa_id) {
      try {
        await supabase.functions.invoke('notificar-correo', {
          body: {
            empresa_id: d.empresa_id, roles: ['admin_empresa', 'operativo'], enlace: '/vehiculos',
            asunto: 'Documento por revisar',
            titulo: 'Hay un documento nuevo por aprobar',
            cuerpo: `${[d.ref, docTipoLabelEntidad(d.entidad, d.tipo)].filter(Boolean).join(' · ')}${d.subido_por ? `, subido por ${d.subido_por}` : ''}.`,
          },
        })
      } catch {}
    }
    return d
  }
  const rows = lsEDocs(); payload.id = newId(); payload.created_at = new Date().toISOString(); rows.unshift(payload); lsSaveEDocs(rows)
  if (payload.estado === 'aprobado') await aprobarDocEntidad(payload, payload.subido_por || '')
  return payload
}

export async function aprobarDocEntidad(doc, revisor = '') {
  const ahora = new Date().toISOString()
  if (isSupabaseConfigured) {
    // Quita la vigencia al anterior del mismo tipo de esa entidad (queda en el historial).
    await supabase.from('entidad_documentos').update({ vigente: false }).eq('entidad', doc.entidad).eq('entidad_id', doc.entidad_id).eq('tipo', doc.tipo).eq('vigente', true)
    await supabase.from('entidad_documentos').update({ estado: 'aprobado', vigente: true, revisado_por: revisor, fecha_revision: ahora, motivo_rechazo: null, vence: doc.vence || null }).eq('id', doc.id)
    return
  }
  const rows = lsEDocs().map((d) => {
    if (d.entidad === doc.entidad && String(d.entidad_id) === String(doc.entidad_id) && d.tipo === doc.tipo && d.vigente) return { ...d, vigente: false }
    if (String(d.id) === String(doc.id)) return { ...d, estado: 'aprobado', vigente: true, revisado_por: revisor, fecha_revision: ahora, motivo_rechazo: null }
    return d
  })
  lsSaveEDocs(rows)
}

export async function rechazarDocEntidad(doc, motivo = '', revisor = '') {
  const ahora = new Date().toISOString()
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('entidad_documentos').update({ estado: 'rechazado', vigente: false, motivo_rechazo: motivo, revisado_por: revisor, fecha_revision: ahora }).eq('id', doc.id)
    if (error) throw error; return
  }
  lsSaveEDocs(lsEDocs().map((d) => String(d.id) === String(doc.id) ? { ...d, estado: 'rechazado', vigente: false, motivo_rechazo: motivo, revisado_por: revisor, fecha_revision: ahora } : d))
}

export async function deleteDocEntidad(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('entidad_documentos').delete().eq('id', id); if (error) throw error; return }
  lsSaveEDocs(lsEDocs().filter((d) => String(d.id) !== String(id)))
}

export async function saveMantPreguntas(empresaId, preguntas) {
  const limpias = (Array.isArray(preguntas) ? preguntas : []).filter((q) => q && q.t)
  if (isSupabaseConfigured && empresaId) {
    const { error } = await supabase.from('empresas').update({ mant_preguntas: limpias }).eq('id', empresaId)
    if (error) throw error
  } else {
    try { const all = JSON.parse(localStorage.getItem('movtek_mant_preguntas') || '{}'); all[empresaId] = limpias; localStorage.setItem('movtek_mant_preguntas', JSON.stringify(all)) } catch {}
  }
  registrarCambio({ accion: 'editar', entidad: 'Preguntas de mantenimiento', descripcion: `${limpias.length} preguntas`, empresa_id: empresaId })
  return limpias
}
export const getRodTurnos = (empresaId) => getListaEmpresa(empresaId, 'rod_turnos', 'movtek_rod_turnos', ROD_TURNOS_DEFAULT)
export const saveRodTurnos = (empresaId, lista) => saveListaEmpresa(empresaId, 'rod_turnos', 'movtek_rod_turnos', lista, ROD_TURNOS_DEFAULT, 'Turnos de rodamiento')

// ================= ALMACENAMIENTO (Storage vs base) =================
// Cuenta cuántas imágenes siguen guardadas como base64 dentro de la base (lo que la llena)
// y cuántas ya están en Storage (solo URL). Estima el espacio ocupado por esas imágenes.
export async function almacenamientoStats() {
  if (!isSupabaseConfigured) return null
  const cnt = async (tabla, col, patron) => {
    try { const { count } = await supabase.from(tabla).select(col, { count: 'exact', head: true }).like(col, patron); return count || 0 }
    catch { return 0 }
  }
  const firmasBase64 = await cnt('preoperacionales', 'firma_url', 'data:%')
  const firmasUrl = await cnt('preoperacionales', 'firma_url', 'http%')
  const logosBase64 = await cnt('empresas', 'logo_url', 'data:%')
  const logosUrl = await cnt('empresas', 'logo_url', 'http%')
  // Estimación aproximada (firma ~12 KB, logo ~120 KB) del espacio que ocupan en la BASE.
  const estMB = (firmasBase64 * 12 + logosBase64 * 120) / 1024
  return { firmasBase64, firmasUrl, logosBase64, logosUrl, estMB }
}

// ¿El propietario (por su id) tiene acceso a este vehículo? Cuenta si es el propietario
// O el tenedor del vehículo (el tenedor tiene los mismos accesos que el propietario).
export const propietarioTieneVehiculo = (v, propId) =>
  !!propId && (String(v?.propietario_id) === String(propId) || String(v?.tenedor_id) === String(propId))

// ---------------- MÓDULO DE COBROS (mensualidad por vehículo) ----------------
const LS_KEY_COB = 'movtek_cobros'
function lsAllCob() { try { return JSON.parse(localStorage.getItem(LS_KEY_COB) || '[]') } catch { return [] } }
function lsSaveCob(rows) { try { localStorage.setItem(LS_KEY_COB, JSON.stringify(rows)) } catch {} }

export const periodoActual = () => fechaLocalISO().slice(0, 7) // 'YYYY-MM'
export const periodoLabel = (p) => {
  if (!p) return '—'
  const [a, m] = p.split('-').map(Number)
  return new Date(a, (m || 1) - 1, 1).toLocaleDateString('es', { month: 'long', year: 'numeric' })
}

// ¿El cobro está vencido? Pendiente y ya pasó el día 10 del mes del cobro (o es de un mes anterior).
// Si tiene un PLAZO vigente (plazo_hasta), no se considera vencido hasta que pase ese plazo.
export function cobroVencido(c, diaLimite = 10) {
  if (!c || (c.estado || 'pendiente') === 'pagado') return false
  if (saldoCobro(c) <= 0) return false
  const hoy = fechaLocalISO()
  if (c.plazo_hasta && hoy <= String(c.plazo_hasta)) return false   // dentro del plazo concedido
  const periodoHoy = hoy.slice(0, 7)
  const dia = Number(hoy.slice(8, 10))
  if ((c.periodo || '') < periodoHoy) return true
  if ((c.periodo || '') === periodoHoy && dia > diaLimite) return true
  return false
}

// Saldo pendiente de un cobro (monto - abonado, nunca negativo).
export const saldoCobro = (c) => Math.max(0, (Number(c?.monto) || 0) - (Number(c?.abonado) || 0))
// Mes siguiente a 'YYYY-MM'.
const siguienteMes = (p) => { let [a, m] = String(p).split('-').map(Number); m++; if (m > 12) { m = 1; a++ } return `${a}-${String(m).padStart(2, '0')}` }

export async function listCobros({ empresaId = null, periodo = '', estado = '', vehiculoId = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('cobros').select('*').order('periodo', { ascending: false })
    if (empresaId) q = q.eq('empresa_id', empresaId)
    if (periodo) q = q.eq('periodo', periodo)
    if (estado) q = q.eq('estado', estado)
    if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId)
    const { data, error } = await q
    if (error) throw error
    return data
  }
  let rows = lsAllCob()
  if (empresaId) rows = rows.filter((r) => r.empresa_id === empresaId)
  if (periodo) rows = rows.filter((r) => r.periodo === periodo)
  if (estado) rows = rows.filter((r) => (r.estado || 'pendiente') === estado)
  if (vehiculoId) rows = rows.filter((r) => String(r.vehiculo_id) === String(vehiculoId))
  return rows.sort((a, b) => (b.periodo || '').localeCompare(a.periodo || ''))
}

export async function saveCobro(data) {
  const payload = { ...data }
  if (isSupabaseConfigured) {
    if (payload.id) {
      const { id, created_at, ...rest } = payload
      const { data: d, error } = await supabase.from('cobros').update(nulls(rest)).eq('id', id).select().single()
      if (error) throw error; return d
    }
    delete payload.id
    const { data: d, error } = await supabase.from('cobros').insert(nulls(payload)).select().single()
    if (error) throw error; return d
  }
  const rows = lsAllCob()
  if (payload.id) { const i = rows.findIndex((r) => String(r.id) === String(payload.id)); if (i >= 0) { rows[i] = { ...rows[i], ...payload }; lsSaveCob(rows); return rows[i] } }
  payload.id = newId(); payload.created_at = new Date().toISOString(); rows.unshift(payload); lsSaveCob(rows); return payload
}

export async function deleteCobro(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('cobros').delete().eq('id', id); if (error) throw error; return }
  lsSaveCob(lsAllCob().filter((r) => String(r.id) !== String(id)))
}

// Registra un ABONO (pago) y lo DISTRIBUYE para un vehículo, en este orden:
//   1) deudas de meses ANTERIORES (de la más vieja a la más nueva)
//   2) el mes que se está pagando (el cobro abierto)
//   3) meses FUTUROS (se crean como prepago si no existen), hasta agotar el dinero
// Devuelve { aplicado:[{periodo,monto,pagado,nuevo?}], sobrante } para mostrar el resumen.
export async function registrarAbono({ empresaId, cobroId, monto, fecha, metodo = 'Efectivo', nota = '', soporte = '' }) {
  const total = Math.round(Number(monto) || 0)
  if (total <= 0) return { aplicado: [], sobrante: 0 }
  const todos = await listCobros({ empresaId }).catch(() => [])
  const abierto = todos.find((c) => String(c.id) === String(cobroId))
  if (!abierto) throw new Error('No se encontró el cobro.')
  const delVeh = todos.filter((c) => String(c.vehiculo_id) === String(abierto.vehiculo_id))
  const noPagado = (c) => (c.estado || 'pendiente') !== 'pagado' && saldoCobro(c) > 0
  const deudas = delVeh.filter((c) => noPagado(c) && (c.periodo || '') < (abierto.periodo || '')).sort((a, b) => (a.periodo || '').localeCompare(b.periodo || ''))
  const futuros = delVeh.filter((c) => noPagado(c) && (c.periodo || '') > (abierto.periodo || '')).sort((a, b) => (a.periodo || '').localeCompare(b.periodo || ''))
  const orden = [...deudas]
  if (noPagado(abierto)) orden.push(abierto)
  orden.push(...futuros)

  let restante = total
  const aplicado = []
  for (const c of orden) {
    if (restante <= 0) break
    const s = saldoCobro(c); if (s <= 0) continue
    const ap = Math.min(restante, s)
    const abonos = Array.isArray(c.abonos) ? [...c.abonos] : []
    abonos.push({ fecha, monto: ap, metodo, nota, soporte })
    const abonado = (Number(c.abonado) || 0) + ap
    const pagado = abonado >= (Number(c.monto) || 0)
    await saveCobro({
      id: c.id, empresa_id: c.empresa_id, vehiculo_id: c.vehiculo_id, placa: c.placa,
      abonos, abonado, estado: pagado ? 'pagado' : 'pendiente', fecha_pago: fecha, metodo,
      ...(soporte ? { comprobante_url: soporte } : {}),
      ...(pagado ? { plazo_hasta: null, plazo_nota: null } : {}),
    })
    restante -= ap
    aplicado.push({ periodo: c.periodo, monto: ap, pagado })
  }

  // Sobrante -> meses futuros nuevos (prepago), usando el valor de administración del año.
  if (restante > 0) {
    let ultimo = delVeh.map((c) => c.periodo).sort().slice(-1)[0] || abierto.periodo
    let guard = 0
    while (restante > 0 && guard < 24) {
      guard++
      ultimo = siguienteMes(ultimo)
      const anio = ultimo.slice(0, 4)
      const montoMes = Number(await getAdminAnual({ empresaId, anio }).catch(() => 0)) || 0
      if (montoMes <= 0) break
      const ap = Math.min(restante, montoMes)
      const pagado = ap >= montoMes
      await saveCobro({
        empresa_id: empresaId, vehiculo_id: abierto.vehiculo_id, placa: abierto.placa,
        propietario_id: abierto.propietario_id || null, tenedor_id: abierto.tenedor_id || null,
        periodo: ultimo, concepto: 'Mensualidad', monto: montoMes,
        abonado: ap, abonos: [{ fecha, monto: ap, metodo, nota, soporte }],
        estado: pagado ? 'pagado' : 'pendiente', fecha_pago: fecha, metodo,
        ...(soporte ? { comprobante_url: soporte } : {}),
      })
      restante -= ap
      aplicado.push({ periodo: ultimo, monto: ap, pagado, nuevo: true })
    }
  }
  return { aplicado, sobrante: restante }
}

// Dar / quitar un PLAZO (días o semanas extra) a un cobro. Solo lo usa el administrativo.
export async function darPlazoCobro({ cobroId, empresaId, placa, hasta, nota }) {
  return saveCobro({ id: cobroId, empresa_id: empresaId, placa, plazo_hasta: hasta || null, plazo_nota: nota || null })
}

// Solicitudes de plazo: contabilidad las pide, el administrativo aprueba/rechaza.
// Todo queda guardado en el cobro (plazo_solicitudes jsonb) como historial.
export const solicitudesPlazo = (c) => Array.isArray(c?.plazo_solicitudes) ? c.plazo_solicitudes : []
export const solicitudPlazoPendiente = (c) => solicitudesPlazo(c).find((s) => s.estado === 'pendiente') || null

// Contabilidad pide un plazo (queda "pendiente" para que el administrativo decida).
export async function solicitarPlazoCobro({ cobro, empresaId, hasta, nota, por }) {
  const lista = solicitudesPlazo(cobro)
  const sol = { id: newId(), por: por || '', fecha: new Date().toISOString(), hasta: hasta || null, nota: nota || '', estado: 'pendiente' }
  return saveCobro({ id: cobro.id, empresa_id: empresaId, placa: cobro.placa, plazo_solicitudes: [...lista, sol] })
}

// El administrativo aprueba o rechaza una solicitud. Si aprueba, aplica el plazo al cobro.
export async function resolverSolicitudPlazo({ cobro, empresaId, solicitudId, aprobar, motivo = '', revisor = '' }) {
  const ahora = new Date().toISOString()
  const lista = solicitudesPlazo(cobro).map((s) => String(s.id) === String(solicitudId)
    ? { ...s, estado: aprobar ? 'aprobada' : 'rechazada', resuelto_por: revisor, resuelto_fecha: ahora, motivo_rechazo: aprobar ? '' : (motivo || '') }
    : s)
  const sol = lista.find((s) => String(s.id) === String(solicitudId))
  const extra = aprobar && sol ? { plazo_hasta: sol.hasta || null, plazo_nota: sol.nota || '' } : {}
  return saveCobro({ id: cobro.id, empresa_id: empresaId, placa: cobro.placa, plazo_solicitudes: lista, ...extra })
}

// ---- Valor de administración por AÑO (lo fija el administrativo). ----
// Es el valor mensual que se cobra a cada vehículo durante ese año.
export async function getAdminAnual({ empresaId, anio }) {
  if (!empresaId || !anio) return 0
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('cobros_admin_anual').select('valor').eq('empresa_id', empresaId).eq('anio', Number(anio)).limit(1)
    return Number(data?.[0]?.valor) || 0
  }
  try { const m = JSON.parse(localStorage.getItem(`movtek_admin_anual_${empresaId}`) || '{}'); return Number(m[String(anio)]) || 0 } catch { return 0 }
}
export async function listAdminAnual({ empresaId }) {
  if (!empresaId) return []
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('cobros_admin_anual').select('anio, valor').eq('empresa_id', empresaId).order('anio', { ascending: false })
    return (data || []).map((r) => ({ anio: Number(r.anio), valor: Number(r.valor) || 0 }))
  }
  try {
    const m = JSON.parse(localStorage.getItem(`movtek_admin_anual_${empresaId}`) || '{}')
    return Object.entries(m).map(([anio, valor]) => ({ anio: Number(anio), valor: Number(valor) || 0 })).sort((a, b) => b.anio - a.anio)
  } catch { return [] }
}
export async function setAdminAnual({ empresaId, anio, valor }) {
  const v = Number(valor) || 0
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('cobros_admin_anual')
      .upsert({ empresa_id: empresaId, anio: Number(anio), valor: v, updated_at: new Date().toISOString() }, { onConflict: 'empresa_id,anio' })
    if (error) throw error
    return v
  }
  try { const m = JSON.parse(localStorage.getItem(`movtek_admin_anual_${empresaId}`) || '{}'); m[String(anio)] = v; localStorage.setItem(`movtek_admin_anual_${empresaId}`, JSON.stringify(m)) } catch {}
  return v
}

// Genera los cobros del periodo para los vehículos vinculados que aún no lo tengan.
export async function generarCobrosMes({ empresaId, periodo }) {
  // Se cobra la administración a todos los vehículos VINCULADOS, aunque estén inactivos
  // (siguen perteneciendo a la empresa). SOLO no se cobra a los DESVINCULADOS.
  const todos = await listVehiculos({ empresaId }).catch(() => [])
  const vehiculos = todos.filter((v) => String(v.desvinculacion || 'NO').toUpperCase() !== 'SI')
  const existentes = await listCobros({ empresaId, periodo }).catch(() => [])
  const yaTiene = new Set(existentes.map((c) => String(c.vehiculo_id)))
  // Valor de administración fijado para el AÑO del periodo (igual para todos los vehículos).
  const anio = String(periodo).slice(0, 4)
  const montoAdmin = await getAdminAnual({ empresaId, anio }).catch(() => 0)
  let creados = 0
  for (const v of vehiculos) {
    if (yaTiene.has(String(v.id))) continue
    // No cobrar meses ANTERIORES a cuando el vehículo se creó en el sistema.
    const creado = String(v.created_at || '').slice(0, 7) // 'YYYY-MM'
    if (creado && periodo < creado) continue
    await saveCobro({
      empresa_id: empresaId, vehiculo_id: v.id, placa: v.placa,
      propietario_id: v.propietario_id || null, tenedor_id: v.tenedor_id || null,
      periodo, concepto: 'Mensualidad', monto: Number(montoAdmin) || Number(v.valor_cobro) || 0, estado: 'pendiente',
    })
    creados++
  }
  return { creados }
}

// Marca en la empresa que los cobros de un periodo ya se generaron (para no repetirlos
// ni "revivir" los que el administrador borró).
async function marcarCobrosGenerados(empresaId, periodo) {
  if (isSupabaseConfigured) {
    try { await supabase.from('empresas').update({ cobros_ultimo_periodo: periodo }).eq('id', empresaId) } catch {}
  } else {
    try { localStorage.setItem(`movtek_cobros_gen_${empresaId}`, periodo) } catch {}
  }
}
function periodoGeneradoLocal(empresaId) {
  try { return localStorage.getItem(`movtek_cobros_gen_${empresaId}`) || '' } catch { return '' }
}

// Genera automáticamente los cobros del mes actual SI aún no se han generado para la empresa.
// Idempotente: si ya se generaron (o se borró alguno a propósito), no vuelve a crearlos.
export async function autoGenerarCobrosSiToca(empresa) {
  if (!empresa?.id) return { generado: false, creados: 0 }
  const periodo = periodoActual()
  // Guarda por sesión: solo intentamos una vez por empresa+mes en este navegador.
  const guardKey = `movtek_cobros_try_${empresa.id}_${periodo}`
  try { if (sessionStorage.getItem(guardKey)) return { generado: false, creados: 0 } } catch {}
  const ultimo = isSupabaseConfigured ? (empresa.cobros_ultimo_periodo || '') : periodoGeneradoLocal(empresa.id)
  if (ultimo === periodo) { try { sessionStorage.setItem(guardKey, '1') } catch {}; return { generado: false, creados: 0 } }
  try { sessionStorage.setItem(guardKey, '1') } catch {}
  const r = await generarCobrosMes({ empresaId: empresa.id, periodo }).catch(() => ({ creados: 0 }))
  await marcarCobrosGenerados(empresa.id, periodo)
  return { generado: true, periodo, creados: r.creados }
}

// Generación manual (botón): crea los que falten y marca el periodo como generado.
export async function generarCobrosMesManual({ empresaId, periodo }) {
  const r = await generarCobrosMes({ empresaId, periodo })
  await marcarCobrosGenerados(empresaId, periodo)
  return r
}

// ¿Se debe BLOQUEAR la generación de FUEC de un vehículo por tener cobros vencidos?
// Modo (en la empresa): 'off' (nunca), 'todos' (todo el parque), 'seleccion' (solo
// vehículos marcados con bloquear_fuec_mora). Devuelve { bloqueado, vencidos, meses }.
export async function fuecBloqueadoPorMora({ empresa, vehiculoId }) {
  try {
    if (!empresa?.id || !vehiculoId) return { bloqueado: false }
    const modo = empresa.fuec_bloqueo_modo || 'off'
    if (modo === 'off') return { bloqueado: false }
    let aplica = modo === 'todos'
    if (modo === 'seleccion') {
      const v = await getVehiculo(vehiculoId).catch(() => null)
      aplica = !!v?.bloquear_fuec_mora
    }
    if (!aplica) return { bloqueado: false }
    const cobros = await listCobros({ empresaId: empresa.id, vehiculoId }).catch(() => [])
    const vencidos = cobros.filter((c) => cobroVencido(c))
    return { bloqueado: vencidos.length > 0, vencidos: vencidos.length, meses: vencidos.map((c) => c.periodo) }
  } catch { return { bloqueado: false } }
}

// Nivel de uso del almacenamiento (estimado) para avisar antes de que se llene la base.
// Límite por defecto: 500 MB (plan gratis de Supabase). El riesgo real de "colapso" es la
// base, que se llena con las imágenes en base64; por eso medimos ese estimado.
export async function nivelAlmacenamiento({ limiteMB = 500 } = {}) {
  const s = await almacenamientoStats().catch(() => null)
  if (!s) return null
  const estMB = s.estMB || 0
  const pct = limiteMB > 0 ? Math.min(100, Math.round((estMB / limiteMB) * 100)) : 0
  const nivel = pct >= 90 ? 'critico' : pct >= 70 ? 'alerta' : 'ok'
  return { estMB, limiteMB, pct, nivel, pendientes: (s.firmasBase64 || 0) + (s.logosBase64 || 0) }
}

// Migra las imágenes base64 que queden en la base a Storage (y deja solo la URL).
export async function migrarImagenesAStorage(onProgress) {
  if (!isSupabaseConfigured) return { ok: false, motivo: 'demo' }
  let firmas = 0, logos = 0
  try {
    const { data: pre } = await supabase.from('preoperacionales').select('id,empresa_id,firma_url').like('firma_url', 'data:%')
    for (const r of (pre || [])) {
      const url = await subirFirma(r.firma_url, r.empresa_id)
      if (url && url !== r.firma_url) { await supabase.from('preoperacionales').update({ firma_url: url }).eq('id', r.id); firmas++ }
      onProgress?.({ firmas, logos })
    }
    const { data: emp } = await supabase.from('empresas').select('id,slug,logo_url').like('logo_url', 'data:%')
    for (const e of (emp || [])) {
      const url = await subirLogo(e.logo_url, e.slug || e.id)
      if (url && url !== e.logo_url) { await supabase.from('empresas').update({ logo_url: url }).eq('id', e.id); logos++ }
      onProgress?.({ firmas, logos })
    }
    return { ok: true, firmas, logos }
  } catch (e) {
    return { ok: false, motivo: 'error', error: e?.message, firmas, logos }
  }
}

// Crea el subdominio de la empresa (Cloudflare + Vercel) de forma automática.
// Llama al endpoint /api/crear-subdominio con la sesión del superadministrador.
// Devuelve { ok, dominio, avisos } o { ok:false, error }.
export async function crearSubdominioEmpresa(slug) {
  if (!isSupabaseConfigured || !slug) return { ok: false, error: 'sin-config' }
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return { ok: false, error: 'sin-sesion' }
    const r = await fetch('/api/crear-subdominio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ slug }),
    })
    return await r.json()
  } catch (e) { return { ok: false, error: e?.message || 'red' } }
}

// ================================================================================
//  CONTENIDO EDITABLE DEL SITIO (lo maneja el superadministrador)
//  empresaId = null  -> contenido de la página principal (landing)
//  empresaId = <id>  -> contenido propio de esa empresa
// ================================================================================
const LS_CONTENT = 'movtek_site_content'
const LS_MEDIA = 'movtek_site_media'

// Devuelve un objeto { clave: valor } con todos los textos/datos de ese ámbito.
export async function getSiteContent(empresaId = null) {
  if (isSupabaseConfigured) {
    let q = supabase.from('site_content').select('clave,valor')
    q = empresaId ? q.eq('empresa_id', empresaId) : q.is('empresa_id', null)
    const { data } = await q
    const out = {}
    for (const r of (data || [])) out[r.clave] = r.valor
    return out
  }
  try {
    const all = JSON.parse(localStorage.getItem(LS_CONTENT) || '{}')
    return all[empresaId || 'landing'] || {}
  } catch { return {} }
}

// Guarda (crea o actualiza) un bloque de contenido por clave.
export async function saveSiteContent(clave, valor, empresaId = null) {
  if (isSupabaseConfigured) {
    let q = supabase.from('site_content').select('id').eq('clave', clave)
    q = empresaId ? q.eq('empresa_id', empresaId) : q.is('empresa_id', null)
    const { data } = await q.limit(1)
    const fila = { clave, valor, empresa_id: empresaId || null, updated_at: new Date().toISOString() }
    if (data?.[0]?.id) {
      const { error } = await supabase.from('site_content').update(fila).eq('id', data[0].id)
      if (error) throw error
    } else {
      const { error } = await supabase.from('site_content').insert(fila)
      if (error) throw error
    }
    return true
  }
  const all = (() => { try { return JSON.parse(localStorage.getItem(LS_CONTENT) || '{}') } catch { return {} } })()
  const k = empresaId || 'landing'
  all[k] = all[k] || {}
  all[k][clave] = valor
  try { localStorage.setItem(LS_CONTENT, JSON.stringify(all)) } catch {}
  return true
}

// Lista imágenes / videos / documentos subidos para ese ámbito (y sección opcional).
export async function listSiteMedia({ empresaId = null, seccion = '' } = {}) {
  if (isSupabaseConfigured) {
    let q = supabase.from('site_media').select('*')
      .order('orden', { ascending: true }).order('created_at', { ascending: true })
    q = empresaId ? q.eq('empresa_id', empresaId) : q.is('empresa_id', null)
    if (seccion) q = q.eq('seccion', seccion)
    const { data } = await q
    return data || []
  }
  try {
    const all = JSON.parse(localStorage.getItem(LS_MEDIA) || '[]')
    return all.filter((m) => (empresaId ? m.empresa_id === empresaId : !m.empresa_id) && (!seccion || m.seccion === seccion))
  } catch { return [] }
}

export async function addSiteMedia({ empresaId = null, seccion = 'galeria', tipo = 'imagen', url, titulo = '', orden = 0 }) {
  if (!url) throw new Error('Falta el archivo.')
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('site_media')
      .insert({ empresa_id: empresaId || null, seccion, tipo, url, titulo, orden }).select().single()
    if (error) throw error
    return data
  }
  const all = (() => { try { return JSON.parse(localStorage.getItem(LS_MEDIA) || '[]') } catch { return [] } })()
  const fila = { id: newId(), empresa_id: empresaId || null, seccion, tipo, url, titulo, orden }
  all.push(fila)
  try { localStorage.setItem(LS_MEDIA, JSON.stringify(all)) } catch {}
  return fila
}

export async function deleteSiteMedia(id) {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('site_media').delete().eq('id', id)
    if (error) throw error
    return true
  }
  const all = (() => { try { return JSON.parse(localStorage.getItem(LS_MEDIA) || '[]') } catch { return [] } })()
  try { localStorage.setItem(LS_MEDIA, JSON.stringify(all.filter((m) => m.id !== id))) } catch {}
  return true
}

// ================================================================================
//  AVISOS / ANUNCIOS (banner con fecha de vencimiento)
// ================================================================================
const LS_AVISOS = 'movtek_avisos'
const lsAvisos = () => { try { return JSON.parse(localStorage.getItem(LS_AVISOS) || '[]') } catch { return [] } }
const lsAvisosSave = (r) => { try { localStorage.setItem(LS_AVISOS, JSON.stringify(r)) } catch {} }

// ¿El aviso le aplica a este rol, según el público elegido?
export function avisoAplicaRol(av, rol) {
  const g = av?.publico || 'todos'
  if (g === 'todos') return true
  if (g === 'oficina') return ['admin', 'admin_empresa', 'operativo'].includes(rol)
  if (g === 'conductores') return rol === 'conductor'
  if (g === 'propietarios') return rol === 'propietario'
  if (g === 'mantenimiento') return rol === 'mantenimiento'
  return false
}

// Avisos VIGENTES para un usuario (para el banner): activos, no vencidos,
// de su empresa (o globales) y que apliquen a su rol.
export async function listAvisosVigentes({ empresaId = null, rol = '' } = {}) {
  const hoy = fechaLocalISO()
  const ahora = new Date()
  const vigente = (a) => {
    if (a.activo === false) return false
    if (!a.hasta) return true
    // Si tiene HORA de fin, vence a esa hora exacta de ese día; si no, al final del día.
    const h = (a.hasta_hora && /^\d{1,2}:\d{2}$/.test(a.hasta_hora)) ? a.hasta_hora : ''
    if (h) {
      const hh = h.length === 4 ? '0' + h : h
      const fin = new Date(`${a.hasta}T${hh}:59`)
      if (!isNaN(fin.getTime())) return ahora <= fin
    }
    return String(a.hasta) >= hoy
  }
  const deMiEmpresa = (a) => !a.empresa_id || (empresaId && String(a.empresa_id) === String(empresaId))
  let rows = []
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('avisos').select('*').order('created_at', { ascending: false })
    rows = data || []
  } else {
    rows = lsAvisos()
  }
  return rows.filter((a) => vigente(a) && deMiEmpresa(a) && avisoAplicaRol(a, rol))
}

// Avisos para la pantalla de gestión. El superadmin ve todos; el resto, los de SU empresa.
export async function listAvisosGestion({ empresaId = null, esAdmin = false } = {}) {
  let rows = []
  if (isSupabaseConfigured) {
    const { data } = await supabase.from('avisos').select('*').order('created_at', { ascending: false })
    rows = data || []
  } else {
    rows = lsAvisos()
  }
  if (esAdmin) return rows
  return rows.filter((a) => empresaId && String(a.empresa_id) === String(empresaId))
}

export async function saveAviso(data) {
  const fila = {
    empresa_id: data.empresa_id || null,
    titulo: (data.titulo || '').trim(),
    cuerpo: data.cuerpo || '',
    enlace: data.enlace || '',
    publico: data.publico || 'todos',
    nivel: data.nivel || 'normal',
    hasta: data.hasta || null,
    hasta_hora: data.hasta_hora || null,
    activo: data.activo !== false,
    creado_por: data.creado_por || '',
  }
  if (!fila.titulo) throw new Error('El aviso necesita un título.')
  if (isSupabaseConfigured) {
    // Si la columna 'hasta_hora' aún no existe en la base, se reintenta sin ella
    // (así crear avisos nunca se rompe por falta de esa columna nueva).
    const sinColumna = (e) => /hasta_hora/.test(e?.message || '') || e?.code === 'PGRST204'
    if (data.id) {
      let { error } = await supabase.from('avisos').update(fila).eq('id', data.id)
      if (error && sinColumna(error)) { const { hasta_hora, ...f2 } = fila; ({ error } = await supabase.from('avisos').update(f2).eq('id', data.id)) }
      if (error) throw error
      return { ...fila, id: data.id }
    }
    let { data: ins, error } = await supabase.from('avisos').insert(fila).select().single()
    if (error && sinColumna(error)) { const { hasta_hora, ...f2 } = fila; ({ data: ins, error } = await supabase.from('avisos').insert(f2).select().single()) }
    if (error) throw error
    return ins
  }
  const rows = lsAvisos()
  if (data.id) { const i = rows.findIndex((r) => r.id === data.id); if (i >= 0) rows[i] = { ...rows[i], ...fila }; }
  else rows.unshift({ ...fila, id: newId(), created_at: new Date().toISOString() })
  lsAvisosSave(rows)
  return fila
}

export async function deleteAviso(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('avisos').delete().eq('id', id); if (error) throw error; return true }
  lsAvisosSave(lsAvisos().filter((r) => r.id !== id)); return true
}

// ================================================================================
//  COTIZACIONES (propuestas comerciales de Movtek) — solo superadmin.
// ================================================================================
const LS_KEY_COT = 'movtek_cotizaciones'
function lsCot() { try { return JSON.parse(localStorage.getItem(LS_KEY_COT) || '[]') } catch { return [] } }
function lsCotSave(rows) { try { localStorage.setItem(LS_KEY_COT, JSON.stringify(rows)) } catch {} }

export async function listCotizaciones() {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.from('cotizaciones').select('*').order('created_at', { ascending: false })
    if (error) throw error
    return data || []
  }
  return lsCot().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
}

export async function getCotizacion(id) {
  if (isSupabaseConfigured) {
    // 1) Función pública: permite ABRIR el brochure con el enlace sin iniciar sesión
    //    (para enviárselo a un cliente). Solo devuelve ESA cotización, no la lista.
    try {
      const { data, error } = await supabase.rpc('cotizacion_publica', { p_id: id })
      if (!error && data) return Array.isArray(data) ? (data[0] || null) : data
    } catch { /* si la función aún no existe, se usa el respaldo */ }
    // 2) Respaldo: lectura directa (funciona para el superadmin con sesión).
    const { data, error } = await supabase.from('cotizaciones').select('*').eq('id', id).single()
    if (error) throw error
    return data
  }
  return lsCot().find((r) => String(r.id) === String(id)) || null
}

export async function saveCotizacion(data) {
  const payload = { ...data }
  if (isSupabaseConfigured) {
    if (payload.id) {
      const { id, created_at, ...rest } = payload
      const { data: d, error } = await supabase.from('cotizaciones').update(nulls(rest)).eq('id', id).select().single()
      if (error) throw error; return d
    }
    delete payload.id
    const { data: d, error } = await supabase.from('cotizaciones').insert(nulls(payload)).select().single()
    if (error) throw error; return d
  }
  const rows = lsCot()
  if (payload.id) { const i = rows.findIndex((r) => String(r.id) === String(payload.id)); if (i >= 0) { rows[i] = { ...rows[i], ...payload }; lsCotSave(rows); return rows[i] } }
  payload.id = newId(); payload.created_at = new Date().toISOString(); rows.unshift(payload); lsCotSave(rows); return payload
}

export async function deleteCotizacion(id) {
  if (isSupabaseConfigured) { const { error } = await supabase.from('cotizaciones').delete().eq('id', id); if (error) throw error; return true }
  lsCotSave(lsCot().filter((r) => String(r.id) !== String(id))); return true
}
