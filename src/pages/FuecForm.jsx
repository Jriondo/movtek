import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  listVehiculos, listConductores, nombreConductor, listClientes, nombreMostrar, saveCliente,
  listDestinos, saveFuec, getFuec, asegurarContratoGrupo, getLogosSistema,
  listTransportadoras, nombreTransportadora, contarFuecCliente, verificarHabilitacionFuec,
  fuecBloqueadoPorMora, crearRutaInicioFuec, importarCatalogoDestinos,
} from '../lib/db'
import { useEmpresa } from '../context/EmpresaContext'
import { useAuth } from '../context/AuthContext'
import { DEPARTAMENTOS_NOMBRES, claveCiudad, nombrePreferidoCiudad } from '../lib/colombia'
import { validarFuec, documentosVehiculo } from '../lib/fuecValidacion'
import { generarNumeroFuec } from '../lib/fuecNumero'
import FechaInput from '../components/FechaInput'
import { aMayus } from '../lib/mayus'

const ESTRATEGIAS = ['N/A', 'CONSORCIO', 'CONVENIO', 'UNIÓN TEMPORAL']
const TIPOS_DOC = ['Cédula de ciudadanía', 'NIT', 'Cédula de extranjería', 'Pasaporte', 'PPT (Permiso por Protección Temporal)', 'Tarjeta de identidad']
const OCASIONAL_VACIO = { tipo_documento: '', documento: '', nombre: '', responsable: true, direccion: '', telefono: '', empresa_nombre: '', empresa_nit: '', resp_nombre: '', resp_cedula: '' }

// Se usa en la plataforma (rutas) y también DENTRO de la app del propietario
// pasando idProp/onDone/onCancel (así no depende del router de la plataforma).
export default function FuecForm({ duplicar = false, idProp = null, onDone = null, onCancel = null }) {
  const { id: idRoute } = useParams()
  const id = idProp ?? idRoute
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const { user, esPropietario, propietarioId } = useAuth()
  const editando = Boolean(id) && !duplicar
  // Guarda el FUEC original (identidad: id, número, contrato hijo) para poder
  // "Editar y guardar" sobre él, incluso cuando se está duplicando.
  const originalRef = useRef(null)
  // Fecha de creación del FUEC original (para saber si aún está dentro del plazo de edición).
  const [creadoEl, setCreadoEl] = useState(null)

  const [vehiculos, setVehiculos] = useState([])
  const [conductores, setConductores] = useState([])
  const [clientes, setClientes] = useState([])
  const [destinos, setDestinos] = useState([])
  const [transportadoras, setTransportadoras] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const [form, setForm] = useState({
    vehiculo_id: '', conductores: [], contratantes: [], objeto_contrato: '',
    itinerarios: [], origen_destino: '', descripcion_recorrido: '', estrategia_comercial: 'N/A', estrategia_con: 'NO APLICA',
    vigencia_inicio: '', vigencia_fin: '', num_maestro: '', num_extracto: '',
  })
  // selección temporal
  const [selCond, setSelCond] = useState('')
  const [selCont, setSelCont] = useState('')
  const [it, setIt] = useState({ depto_origen: '', ciudad_origen: '', depto_destino: '', ciudad_destino: '' })
  const [ocasional, setOcasional] = useState(OCASIONAL_VACIO)
  const [hijoActual, setHijoActual] = useState(null)
  const [avisosHab, setAvisosHab] = useState([])

  // Recarga vehículos y conductores (datos y vencimientos siempre frescos).
  const recargarFlota = () => {
    listVehiculos({ empresaId: empresa?.id }).then(setVehiculos).catch(() => {})
    listConductores({ empresaId: empresa?.id }).then((cs) => {
      // Sin conductores repetidos (uno por documento).
      const vistos = new Set(); const out = []
      for (const c of (cs || [])) { const k = String(c.documento || '').trim() || `id:${c.id}`; if (!vistos.has(k)) { vistos.add(k); out.push(c) } }
      setConductores(out)
    }).catch(() => {})
  }

  // Carga las ciudades SOLO desde la Matriz de destinos (base de datos). Si la Matriz
  // estuviera vacía, la siembra una vez con el catálogo oficial para que nunca falten.
  async function cargarDestinos() {
    try {
      // Traemos las ciudades directo (1 consulta). Solo si estuviera vacía la sembramos
      // y volvemos a traer. Así, en el uso normal, ya no gastamos la consulta de "contar".
      let d = await listDestinos({})
      if (!d || d.length === 0) {
        try { await importarCatalogoDestinos() } catch {}
        d = await listDestinos({})
      }
      setDestinos((d || []).filter((x) => x.estado !== 'inactivo'))
    } catch { /* noop */ }
  }

  useEffect(() => {
    recargarFlota()
    cargarDestinos()
    listTransportadoras({ empresaId: empresa?.id }).then(setTransportadoras).catch(() => {})
    // Asegura el contrato automático "grupo específico" y carga los clientes.
    ;(async () => {
      await asegurarContratoGrupo(empresa?.id)
      setClientes(await listClientes({ empresaId: empresa?.id }))
    })().catch(() => {})
  }, [empresa?.id])

  // Si actualizas el SOAT u otro documento en otra pantalla y vuelves aquí,
  // se recargan los vencimientos frescos (no se queda con la fecha vieja).
  useEffect(() => {
    // Al volver a esta pestaña, recarga TODO lo que pudo cambiar en otra parte
    // (vehículos, conductores, clientes, transportadoras y destinos): así, lo que
    // crees o actualices aparece solo, sin salir y volver a entrar al FUEC.
    const refrescar = () => {
      if (document.visibilityState === 'hidden') return
      recargarFlota()
      listClientes({ empresaId: empresa?.id }).then(setClientes).catch(() => {})
      listTransportadoras({ empresaId: empresa?.id }).then(setTransportadoras).catch(() => {})
      cargarDestinos()
    }
    window.addEventListener('focus', refrescar)
    document.addEventListener('visibilitychange', refrescar)
    return () => {
      window.removeEventListener('focus', refrescar)
      document.removeEventListener('visibilitychange', refrescar)
    }
  }, [empresa?.id])

  useEffect(() => {
    if (!id) return
    getFuec(id).then((f) => {
      if (!f) return
      originalRef.current = f
      setCreadoEl(f.created_at || null)
      const base = { ...f }
      // Al duplicar: se carga la info pero se crea un FUEC NUEVO (se limpia identidad).
      if (duplicar) { delete base.id; delete base.created_at; delete base.numero_fuec; delete base.contrato_hijo }
      base.num_maestro = String(base.no_maestro || '').replace(/\D/g, '')
      base.num_extracto = duplicar ? '' : String(base.contrato_hijo || '').replace(/\D/g, '')
      setForm((prev) => ({ ...prev, ...base }))
      if (f.ocasional) setOcasional({ ...OCASIONAL_VACIO, ...f.ocasional })
      verificarHabilitacionFuec(f).then(setAvisosHab).catch(() => {})
    })
  }, [id, duplicar])

  // Cuenta cuántos FUEC (contrato hijo) lleva el contratante principal.
  useEffect(() => {
    const primary = form.contratantes[0]
    if (primary?.id) contarFuecCliente(primary.id).then(setHijoActual).catch(() => setHijoActual(null))
    else setHijoActual(null)
  }, [form.contratantes])

  // Sugiere el consecutivo del extracto (contrato hijo) = siguiente número. El usuario puede editarlo.
  useEffect(() => {
    if (editando) return
    if (hijoActual != null && !form.num_extracto) set('num_extracto', String(hijoActual + 1).padStart(4, '0'))
  }, [hijoActual, editando])

  const vehiculo = useMemo(() => vehiculos.find((v) => String(v.id) === String(form.vehiculo_id)), [vehiculos, form.vehiculo_id])
  // Ciudades que salen en los menús de origen/destino.
  // FUENTE ÚNICA = la "Matriz de destinos" (base de datos). Así, lo que la empresa
  // borre o edite ahí se refleja aquí al instante y NO salen lugares repetidos.
  // Solo si un departamento no tiene NINGÚN destino guardado se usa, como respaldo,
  // el catálogo oficial de Colombia (para que el menú nunca quede vacío).
  const ciudadesDe = (dep) => {
    // FUENTE ÚNICA = la Matriz de destinos (base de datos). Lo que la empresa edite ahí
    // es exactamente lo que sale aquí. Quita repetidos (ignora mayúsculas/tildes/espacios
    // y junta variantes del mismo municipio: Mompós/Mompox), muestra la forma preferida
    // y ordena alfabéticamente.
    const propios = destinos.filter((d) => d.departamento === dep).map((d) => d.nombre)
    const vistos = new Map()
    for (const nombre of propios) { const k = claveCiudad(nombre); if (!vistos.has(k)) vistos.set(k, nombrePreferidoCiudad(nombre)) }
    return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'es'))
  }

  // El propietario solo puede usar sus propios vehículos (como propietario o tenedor).
  // Además, si el CONTRATANTE tiene vehículos asociados (scope 'seleccion'), solo esos.
  const vehiculosDisponibles = useMemo(() => {
    let lista = vehiculos.filter((v) => v.estado !== 'inactivo' || String(v.id) === String(form.vehiculo_id))
    if (esPropietario && propietarioId) {
      lista = lista.filter((v) => String(v.propietario_id) === String(propietarioId) || String(v.tenedor_id) === String(propietarioId))
    }
    const cid = form.contratantes[0]?.id
    const cli = cid ? clientes.find((x) => String(x.id) === String(cid)) : null
    if (cli && cli.vehiculos_scope === 'seleccion' && Array.isArray(cli.vehiculos_ids) && cli.vehiculos_ids.length) {
      const permit = new Set(cli.vehiculos_ids.map(String))
      lista = lista.filter((v) => permit.has(String(v.id)) || String(v.id) === String(form.vehiculo_id))
    }
    return lista
  }, [vehiculos, esPropietario, propietarioId, form.vehiculo_id, form.contratantes, clientes])

  // Contratantes disponibles. El PROPIETARIO solo ve/usa los SUYOS: los generales
  // (scope 'todos' / sin restricción) y los que estén asociados a alguno de sus vehículos.
  const clientesDisponibles = useMemo(() => {
    const activos = clientes.filter((c) => c.estado !== 'inactivo')
    if (!esPropietario || !propietarioId) return activos
    const misVeh = new Set(
      vehiculos
        .filter((v) => String(v.propietario_id) === String(propietarioId) || String(v.tenedor_id) === String(propietarioId))
        .map((v) => String(v.id))
    )
    return activos.filter((c) => {
      if (c.vehiculos_scope !== 'seleccion') return true
      const ids = Array.isArray(c.vehiculos_ids) ? c.vehiculos_ids.map(String) : []
      return ids.some((id) => misVeh.has(id))
    })
  }, [clientes, esPropietario, propietarioId, vehiculos])

  // Conductores disponibles. El PROPIETARIO solo puede usar los asignados a la placa elegida.
  // El admin / admin de empresa / operativo pueden elegir CUALQUIER conductor activo.
  const conductoresDisponibles = useMemo(() => {
    const porNombre = (a, b) => nombreConductor(a).localeCompare(nombreConductor(b), 'es', { sensitivity: 'base' })
    const activos = conductores.filter((c) => c.estado_habilitacion !== 'inactivo')
    const asignados = vehiculo?.conductores_asignados || []
    if (esPropietario && asignados.length) {
      const ids = new Set(asignados.map((a) => String(a.id)))
      return activos.filter((c) => ids.has(String(c.id))).sort(porNombre)
    }
    return [...activos].sort(porNombre)
  }, [conductores, vehiculo, esPropietario])

  // Aviso de vigencia del contrato del contratante (recordatorio: a un mes o menos de vencer).
  const avisoContrato = useMemo(() => {
    const cid = form.contratantes[0]?.id
    const cli = cid ? clientes.find((x) => String(x.id) === String(cid)) : null
    if (!cli || cli.tiene_contrato !== 'si' || !cli.contrato_fecha_fin) return ''
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
    const fin = new Date(`${cli.contrato_fecha_fin}T00:00:00`)
    if (isNaN(fin.getTime())) return ''
    const dias = Math.round((fin - hoy) / 86400000)
    const fmt = String(cli.contrato_fecha_fin).split('-').reverse().join('/')
    if (dias < 0) return `⚠️ El contrato de este contratante venció el ${fmt}.`
    if (dias <= 30) return `⏳ El contrato de este contratante vence el ${fmt} (falta${dias === 1 ? '' : 'n'} ${dias} día${dias === 1 ? '' : 's'}).`
    return ''
  }, [form.contratantes, clientes])

  // Validación de documentos (vencidos / por vencer / convenio).
  const validacion = useMemo(
    () => validarFuec({ vehiculo, conductores: form.conductores, vigenciaFin: form.vigencia_fin }),
    [vehiculo, form.conductores, form.vigencia_fin]
  )
  const docs = useMemo(() => documentosVehiculo(vehiculo, form.conductores), [vehiculo, form.conductores])
  const hoy = new Date().toISOString().slice(0, 10)
  const grupo = form.contratantes.find((x) => x.es_grupo)
  // Si el contratante del grupo específico tiene NIT (empresa), se piden los datos del responsable.
  const grupoEsNit = ocasional.tipo_documento === 'NIT'
  const setOc = (k, v) => setOcasional((o) => ({ ...o, [k]: v }))
  // Un FUEC solo se puede modificar hasta medianoche del día en que se creó.
  const hoyLocal = new Date().toLocaleDateString('en-CA')
  // ¿El FUEC original sigue dentro del plazo de edición (se creó HOY)?
  const dentroDePlazo = creadoEl
    ? (new Date(creadoEl).toLocaleDateString('en-CA') === hoyLocal)
    : (!(editando || duplicar)) // FUEC nuevo desde cero: no aplica plazo
  const puedeModificar = editando ? dentroDePlazo : true
  const forzarNuevo = editando && !puedeModificar
  // Límite de 9999 contratos hijo (FUEC) por contrato maestro.
  const creaNuevo = !editando || forzarNuevo
  const limiteHijo = creaNuevo && hijoActual != null && hijoActual >= 9999
  const faltanDatos = camposFaltantesFuec(form, vehiculo)
  // Modo de los botones: al editar o duplicar se ofrecen las dos opciones (nuevo / editar),
  // pero "Editar y guardar" solo mientras el FUEC original siga dentro del plazo (se creó hoy).
  const modoEditarODuplicar = editando || duplicar
  const permiteEditarExistente = (editando || duplicar) && dentroDePlazo
  // Si el grupo específico tiene NIT, no se puede guardar hasta llenar nombre + cédula del responsable.
  const grupoRespFalta = Boolean(grupo) && grupoEsNit &&
    (!String(ocasional.resp_nombre || '').trim() || !String(ocasional.resp_cedula || '').trim())
  // Si el contratante del grupo específico es PARTICULAR (persona, no NIT): nombre, documento,
  // dirección y teléfono son obligatorios antes de poder generar el FUEC.
  const grupoParticularFalta = Boolean(grupo) && !grupoEsNit && (
    !String(ocasional.nombre || '').trim() ||
    !String(ocasional.documento || '').trim() ||
    !String(ocasional.direccion || '').trim() ||
    !String(ocasional.telefono || '').trim()
  )
  const numeroFuecPreview = useMemo(
    () => generarNumeroFuec({ empresa, contratoMaestro: form.num_maestro, contratoHijo: form.num_extracto, anio: String(form.vigencia_inicio || '').slice(0, 4) || undefined }),
    [empresa, form.num_maestro, form.num_extracto, form.vigencia_inicio]
  )
  const faltaNumeracionEmpresa = !empresa?.dir_territorial || !empresa?.resolucion || !empresa?.anio_habilitacion

  const set = (c, v) => setForm((f) => ({ ...f, [c]: aMayus(c, v) }))

  function addConductor() {
    const c = conductores.find((x) => String(x.id) === String(selCond))
    if (!c) return
    if (form.conductores.some((x) => String(x.id) === String(c.id))) {
      alert(`${nombreConductor(c)} ya está en la lista de conductores de este FUEC.`)
      setSelCond('')
      return
    }
    set('conductores', [...form.conductores, {
      id: c.id, nombre: nombreConductor(c), documento: c.documento,
      licencia_numero: c.licencia_numero || '', licencia_vencimiento: c.licencia_vencimiento || '',
      vigencia_seguridad: c.vigencia_seguridad || '',
    }])
    setSelCond('')
  }
  function addContratante() {
    const c = clientes.find((x) => String(x.id) === String(selCont))
    if (!c) return
    // Solo UN contratante por FUEC: el nuevo reemplaza al anterior.
    set('contratantes', [{
      id: c.id, nombre: nombreMostrar(c), documento: c.documento || '', no_maestro: c.contrato_maestro_nro || '',
      es_grupo: !!c.es_grupo_especifico, tipo_contrato: c.tipo_contrato || '',
      resp_nombre: c.nombre_responsable || '', resp_cedula: c.doc_responsable || '',
      resp_telefono: c.telefono_responsable || '', resp_direccion: c.direccion || '',
    }])
    if (!form.objeto_contrato && c.objeto_contrato) set('objeto_contrato', c.objeto_contrato)
    if (!form.num_maestro && c.contrato_maestro_nro) set('num_maestro', String(c.contrato_maestro_nro).replace(/\D/g, ''))
    // Si este contratante restringe vehículos y el ya elegido no está, lo limpiamos.
    if (c.vehiculos_scope === 'seleccion' && Array.isArray(c.vehiculos_ids) && c.vehiculos_ids.length
        && form.vehiculo_id && !c.vehiculos_ids.map(String).includes(String(form.vehiculo_id))) {
      set('vehiculo_id', '')
      alert('El vehículo que habías elegido no está asociado a este contratante. Elige uno de los vehículos asociados a él.')
    }
    setSelCont('')
  }
  // Edita un dato del contratante ya elegido (para completar lo que falte, obligatorio).
  function setContratanteDato(campo, valor) {
    setForm((fm) => {
      if (!fm.contratantes.length) return fm
      const c = { ...fm.contratantes[0], [campo]: valor }
      return { ...fm, contratantes: [c, ...fm.contratantes.slice(1)] }
    })
  }
  function addItinerario() {
    if (form.itinerarios.length >= 1) return // solo un origen–destino
    if (!it.ciudad_origen || !it.ciudad_destino) return
    setForm((fm) => ({ ...fm, itinerarios: [it] }))
    setIt({ depto_origen: '', ciudad_origen: '', depto_destino: '', ciudad_destino: '' })
  }
  const quitar = (campo, i) => set(campo, form[campo].filter((_, idx) => idx !== i))

  async function guardar(irAImprimir = false, modo = 'auto') {
    // modo: 'nuevo' = crea un FUEC nuevo | 'editar' = modifica el existente | 'auto' = según contexto.
    const esEditar = modo === 'editar' || (modo === 'auto' && editando && !forzarNuevo)
    const esNuevoDesdeExistente = !esEditar && (editando || duplicar) // crear uno nuevo partiendo de otro
    const orig = originalRef.current || {}
    // Validación de campos obligatorios — no deja continuar hasta llenar todo.
    const falta = camposFaltantesFuec(form, vehiculo)
    if (falta.length) { setMsg(`Faltan por llenar: ${falta.join(', ')}.`); return }
    // Protección contra fechas invertidas: el vencimiento no puede ser anterior al inicio.
    if (form.vigencia_inicio && form.vigencia_fin && form.vigencia_fin < form.vigencia_inicio) {
      setMsg('⚠️ La fecha de vencimiento debe ser igual o posterior a la fecha inicial. Revisa las fechas.')
      return
    }
    // El número del FUEC toma el año de la vigencia inicial (ver más abajo).
    const anioIni = String(form.vigencia_inicio || '').slice(0, 4)
    // Confirmación solo al MODIFICAR un FUEC existente (flujo Editar). En nuevo y duplicado no pregunta.
    if (editando && esEditar && !window.confirm('¿Estás seguro de EDITAR y guardar los cambios en este FUEC?')) return
    if (limiteHijo || (esNuevoDesdeExistente && hijoActual != null && hijoActual >= 9999)) { setMsg('Este contrato maestro alcanzó el límite de 9999 FUEC. No se pueden generar más con este contrato.'); return }
    if (validacion.bloqueos.length) { setMsg(validacion.bloqueos[0]); return }
    // Bloqueo por mora: si el vehículo tiene cobros vencidos y la empresa activó el bloqueo.
    if (!esEditar && form.vehiculo_id) {
      const mora = await fuecBloqueadoPorMora({ empresa, vehiculoId: form.vehiculo_id })
      if (mora.bloqueado) {
        setMsg(`🔒 El vehículo ${vehiculo?.placa || ''} tiene ${mora.vencidos} cobro(s) vencido(s). No se puede generar FUEC hasta ponerse al día (módulo Cobros).`)
        return
      }
    }
    const primary = form.contratantes[0]
    if (primary.es_grupo) {
      const oc = ocasional
      if (!String(oc.nombre || '').trim() || !String(oc.documento || '').trim()) {
        setMsg('Completa el nombre y el documento del contratante (grupo específico).'); return
      }
      // Si el contratante tiene NIT (empresa), el responsable del contrato es obligatorio.
      if (oc.tipo_documento === 'NIT' && (!String(oc.resp_nombre || '').trim() || !String(oc.resp_cedula || '').trim())) {
        setMsg('Como el contratante tiene NIT, debes llenar el nombre y la cédula del responsable del contrato.'); return
      }
      // Si el contratante es PARTICULAR (persona), nombre, documento, dirección y teléfono son obligatorios.
      if (oc.tipo_documento !== 'NIT' && (!String(oc.direccion || '').trim() || !String(oc.telefono || '').trim())) {
        setMsg('Completa todos los datos del contratante particular: nombre, cédula, dirección y teléfono.'); return
      }
    }
    setBusy(true); setMsg('')
    try {
      // Datos del contratante: del cliente, o del sub-formulario si es "grupo específico".
      let c_nombre = primary.nombre, c_doc = primary.documento || ''
      let r_nombre = primary.resp_nombre || '', r_cedula = primary.resp_cedula || '', r_tel = primary.resp_telefono || '', r_dir = primary.resp_direccion || ''
      if (primary.es_grupo) {
        const oc = ocasional
        c_nombre = oc.nombre; c_doc = oc.documento
        r_tel = oc.telefono; r_dir = oc.direccion
        if (oc.tipo_documento === 'NIT') {
          // Contratante empresa (NIT): el responsable del contrato es una persona aparte.
          r_nombre = oc.resp_nombre || ''; r_cedula = oc.resp_cedula || ''
        } else {
          // Contratante persona: es su propio responsable.
          r_nombre = oc.nombre; r_cedula = oc.documento
        }
      }
      // "Foto" de los datos de la empresa al momento de generar el FUEC (encabezado inmutable).
      // Incluye los logos del sistema (ISO, Ministerio, Vigilado) para que, si luego se cambian,
      // los FUEC ya creados NO cambien: quedan como se crearon.
      const emp = empresa || {}
      const sistema = await getLogosSistema().catch(() => ({}))
      const empresa_snapshot = {
        razon_social: emp.razon_social || '', nombre: emp.nombre || '', nit: emp.nit || '',
        direccion: emp.direccion || '', ciudad: emp.ciudad || '', telefonos: emp.telefonos || '',
        email: emp.email || '', logo_url: emp.logo_url || '', eslogan: emp.eslogan || '',
        resolucion: emp.resolucion || '',
        dir_territorial: emp.dir_territorial || '', anio_habilitacion: emp.anio_habilitacion || '',
        color_primario: emp.color_primario || '', color_acento: emp.color_acento || '',
        firma_url: emp.firma_url || '',
        sistema: {
          iso_url: sistema?.iso_url || '', mintransporte_url: sistema?.mintransporte_url || '',
          vigilado_url: sistema?.vigilado_url || '',
        },
      }
      // Número oficial del FUEC (solo al crear uno nuevo; al editar se conserva el existente).
      const num_maestro = form.num_maestro || primary.no_maestro || ''
      // Como FUEC nuevo a partir de otro, toma el siguiente consecutivo (contrato hijo) del contratante.
      const num_extracto = (esNuevoDesdeExistente && hijoActual != null)
        ? String(hijoActual + 1).padStart(4, '0')
        : (form.num_extracto || '')
      const numero_fuec = esEditar
        ? (form.numero_fuec || orig.numero_fuec || generarNumeroFuec({ empresa: emp, contratoMaestro: num_maestro, contratoHijo: num_extracto, anio: anioIni || undefined }))
        : generarNumeroFuec({ empresa: emp, contratoMaestro: num_maestro, contratoHijo: num_extracto, anio: anioIni || undefined })
      const payload = {
        ...form,
        empresa_id: empresa?.id,
        empresa_snapshot,
        numero_fuec,
        contrato_hijo: num_extracto || undefined,
        placa: vehiculo.placa, movil: vehiculo.numero_interno,
        marca: vehiculo.marca, modelo: vehiculo.modelo, clase: vehiculo.clase, tarjeta_operacion: vehiculo.tarjeta_operacion,
        cliente_id: primary.id, no_maestro: num_maestro, tipo_contrato: primary.tipo_contrato || '',
        contratante_nombre: c_nombre, contratante_doc: c_doc,
        resp_nombre: r_nombre, resp_cedula: r_cedula, resp_telefono: r_tel, resp_direccion: r_dir,
        ocasional: primary.es_grupo ? ocasional : null,
        // ORIGEN-DESTINO del documento = itinerario (origen – destino) + la descripción libre del usuario,
        // calculado FRESCO cada vez (no se acumula al editar, porque la descripción no incluye el itinerario).
        origen_destino: (() => {
          const itin = (form.itinerarios || []).map((i) => `${i.ciudad_origen} - ${i.ciudad_destino}`).join(', ')
          const desc = (form.descripcion_recorrido || '').trim()
          const combinado = [itin, desc].filter(Boolean).join('. ').toUpperCase()
          return combinado || (form.origen_destino || '').trim().toUpperCase() // respaldo para FUEC viejos sin itinerario
        })(),
        usuario: (user?.email || '').split('@')[0] || 'usuario',
        estado: 'activo',
      }
      // Estos van aparte (no son columnas de la tabla fuec).
      delete payload.num_maestro
      delete payload.num_extracto
      if (esEditar) {
        // Editar y guardar sobre el FUEC original: conserva su identidad (id, número, contrato hijo).
        payload.id = id
        payload.numero_fuec = numero_fuec
        if (!payload.contrato_hijo) payload.contrato_hijo = orig.contrato_hijo
      } else {
        // FUEC nuevo: se genera un registro distinto.
        delete payload.id; delete payload.created_at; delete payload.updated_at
      }
      const saved = await saveFuec(payload)
      // Guarda en el cliente los datos que se completaron en el FUEC (NIT, dirección,
      // teléfono y responsable), para no volver a escribirlos la próxima vez. No bloquea el FUEC.
      if (primary.id && !primary.es_grupo) {
        try {
          await saveCliente({
            id: primary.id, documento: c_doc, direccion: r_dir,
            telefono_responsable: r_tel, nombre_responsable: r_nombre, doc_responsable: r_cedula,
          })
        } catch { /* si falla, el FUEC igual queda guardado */ }
      }
      // Crea UNA ruta en el plan de rodamiento, en la fecha de inicio del FUEC.
      // Las demás rutas se agregan manualmente con "+ Servicio". No bloquea el FUEC.
      try {
        const r = await crearRutaInicioFuec({ ...payload, id: saved.id, empresa_id: saved.empresa_id || payload.empresa_id })
        if (r.creadas > 0) {
          alert('✓ Se creó la ruta del FUEC en el plan de rodamiento (en su fecha de inicio). Las demás rutas puedes agregarlas con "+ Servicio".')
        } else if (r.errores) {
          alert(`FUEC guardado, pero no se pudo crear la ruta en el plan de rodamiento. Detalle: ${r.ultimoError || 'permiso insuficiente'}.`)
        }
      } catch { /* la generación es un extra: nunca bloquea el FUEC */ }
      if (onDone) { onDone(saved.id, { imprimir: irAImprimir }); return }
      if (irAImprimir) navigate(`/fuec/${saved.id}/imprimir`)
      else navigate('/fuec')
    } catch (e) {
      setMsg('No se pudo guardar. ' + (e?.message || ''))
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <button onClick={() => onCancel ? onCancel() : navigate('/fuec')} className="text-sm font-semibold text-brand-500 hover:underline">← FUEC</button>
        <h1 className="mt-1 font-display text-2xl font-extrabold text-ink">{duplicar ? 'Duplicar FUEC' : editando ? 'Editar FUEC' : 'Generar FUEC'}</h1>
        <p className="mt-0.5 text-sm text-ink-soft">Completa los datos del contrato; el documento se arma automáticamente con el formato oficial.</p>
      </div>

      {avisosHab.length > 0 && (
        <div className="rounded-xl bg-coral-400/15 px-4 py-3 text-sm text-coral-500">
          <b>⚠️ Elementos inhabilitados:</b>
          <ul className="mt-1 list-disc pl-5">{avisosHab.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}

      {/* Vehículo */}
      <div className="card p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-brand-500" />🚐 Placa y características del vehículo</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Placa</label>
            {/* Buscador: escribe la placa (o marca/línea) para filtrar; ordenado por placa. */}
            <Picker value={form.vehiculo_id} onChange={(id) => set('vehiculo_id', id)}
              options={[...vehiculosDisponibles]
                .sort((a, b) => String(a.placa || '').localeCompare(String(b.placa || ''), 'es', { sensitivity: 'base', numeric: true }))
                .map((v) => ({ id: v.id, label: `${v.placa || ''} · ${v.marca || ''} ${v.linea || ''}`.trim() }))}
              placeholder="🔍 Buscar por placa…" />
          </div>
          {vehiculo && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-cloud p-3 text-sm sm:grid-cols-3">
              <Dato k="Modelo" v={vehiculo.modelo} /><Dato k="Marca" v={vehiculo.marca} /><Dato k="Clase" v={vehiculo.clase} />
              <Dato k="N° interno" v={vehiculo.numero_interno} /><Dato k="Tarjeta op." v={vehiculo.tarjeta_operacion} />
            </div>
          )}
        </div>
      </div>

      {/* Estado de documentos (validación) */}
      {vehiculo && (
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-brand-500" />📋 Estado de documentos</h2>
            <button type="button" onClick={recargarFlota} className="text-xs font-semibold text-brand-500 hover:underline">🔄 Actualizar documentos</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {docs.map(([nombre, fecha]) => {
              const dias = Math.round((new Date(fecha) - new Date(hoy)) / 86400000)
              const estado = fecha < hoy ? 'vencido' : dias <= 30 ? 'porvencer' : 'vigente'
              const clase = estado === 'vencido' ? 'bg-coral-400/15 text-coral-500'
                : estado === 'porvencer' ? 'bg-amber-100 text-amber-700' : 'bg-mint-500/15 text-mint-600'
              const txt = estado === 'vencido' ? 'Vencido' : estado === 'porvencer' ? `Vence en ${dias} d` : 'Vigente'
              return (
                <div key={nombre} className="flex items-center justify-between rounded-lg border border-cloud-line px-3 py-2 text-sm">
                  <span className="text-ink">{nombre}</span>
                  <span className={`pill ${clase}`}>{txt} · {fecha.split('-').reverse().join('/')}</span>
                </div>
              )
            })}
            {docs.length === 0 && <p className="text-sm text-ink-soft">Este vehículo no tiene fechas de documentos registradas.</p>}
          </div>

          {validacion.limite && validacion.bloqueos.length === 0 && (
            <p className="mt-4 rounded-xl bg-brand-50 px-4 py-2.5 text-sm text-brand-600">
              ✅ Vigencia máxima permitida: <b>{validacion.limite.split('-').reverse().join('/')}</b> (vence {validacion.limiteDoc}).
            </p>
          )}
        </div>
      )}

      {/* Conductores */}
      <ListaCard titulo="👤 Conductores"
        sel={<Picker value={selCond} onChange={setSelCond} onAdd={addConductor}
          options={conductoresDisponibles.map((c) => ({ id: c.id, label: `${nombreConductor(c)} · ${c.documento || ''}` }))} placeholder={(esPropietario && !vehiculo) ? 'Elige primero el vehículo' : 'Selecciona conductor…'} />}
        items={form.conductores} render={(c) => `${c.nombre} · ${c.documento || ''}`} onQuitar={(i) => quitar('conductores', i)} />

      {/* Contratante */}
      <ListaCard titulo="🏢 Contratante"
        sel={form.contratantes.length === 0
          ? <Picker value={selCont} onChange={setSelCont} onAdd={addContratante}
              options={clientesDisponibles.map((c) => ({ id: c.id, label: `${nombreMostrar(c)}${c.documento ? ' · NIT ' + c.documento : ''}${c.contrato_maestro_nro ? ' · ' + c.contrato_maestro_nro : ''}` }))} placeholder="Busca por nombre o NIT…" />
          : null}
        items={form.contratantes} render={(c) => `${c.nombre}${c.no_maestro ? ' · Maestro ' + c.no_maestro : ''}`} onQuitar={(i) => quitar('contratantes', i)}>
        <div className="mt-3">
          <label className="label">Objeto del contrato</label>
          <textarea className="input h-20" value={form.objeto_contrato} onChange={(e) => set('objeto_contrato', e.target.value)} />
        </div>
      </ListaCard>

      {/* Datos del contratante: se despliegan solos al elegirlo y son obligatorios. */}
      {form.contratantes.length > 0 && !grupo && (() => {
        const c = form.contratantes[0]
        const cli = clientes.find((x) => String(x.id) === String(c.id))
        const falta = (v) => !String(v || '').trim()
        const ring = (v) => (falta(v) ? ' ring-2 ring-coral-400' : '')
        const incompleto = falta(c.documento) || falta(c.nombre) || falta(c.resp_direccion) || falta(c.resp_telefono) || falta(c.resp_nombre) || falta(c.resp_cedula)
        // El maestro ya está creado con sus datos: si están completos, no hace falta mostrarlos
        // ni editarlos aquí. Solo se despliega el bloque cuando al cliente le falta algún dato
        // obligatorio, para poder completarlo sin salir del FUEC.
        if (!incompleto) return null
        return (
          <div className="card border-2 border-coral-300 p-5 sm:p-6">
            <h2 className="mb-1 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-coral-400" />📋 Datos del contratante</h2>
            <p className="mb-4 text-xs text-ink-soft">A este contratante le faltan datos <b>obligatorios</b> para el FUEC (en rojo). Complétalos aquí; también se guardan en el cliente.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre / Razón social *" className="sm:col-span-2"><input className={`input${ring(c.nombre)}`} value={c.nombre || ''} onChange={(e) => setContratanteDato('nombre', e.target.value)} placeholder="Nombre o razón social" /></Field>
              <Field label="Tipo de documento"><input className="input bg-cloud" value={cli?.tipo_documento || (cli?.tipo_persona === 'juridica' ? 'NIT' : 'Cédula de ciudadanía')} readOnly /></Field>
              <Field label="NIT / Documento *"><input className={`input${ring(c.documento)}`} value={c.documento || ''} onChange={(e) => setContratanteDato('documento', e.target.value)} placeholder="N° de NIT o documento" /></Field>
              <Field label="Dirección *"><input className={`input${ring(c.resp_direccion)}`} value={c.resp_direccion || ''} onChange={(e) => setContratanteDato('resp_direccion', e.target.value)} placeholder="Dirección del contratante" /></Field>
              <Field label="Teléfono *"><input className={`input${ring(c.resp_telefono)}`} value={c.resp_telefono || ''} onChange={(e) => setContratanteDato('resp_telefono', e.target.value)} placeholder="Teléfono" /></Field>
              <Field label="Responsable del contrato *"><input className={`input${ring(c.resp_nombre)}`} value={c.resp_nombre || ''} onChange={(e) => setContratanteDato('resp_nombre', e.target.value)} placeholder="Nombre del responsable" /></Field>
              <Field label="Cédula del responsable *"><input className={`input${ring(c.resp_cedula)}`} value={c.resp_cedula || ''} onChange={(e) => setContratanteDato('resp_cedula', e.target.value)} placeholder="Cédula del responsable" /></Field>
            </div>
            {incompleto && <p className="mt-3 rounded-lg bg-coral-400/15 px-3 py-2 text-sm font-semibold text-coral-500">⚠️ Faltan datos del contratante (en rojo). Son obligatorios para generar el FUEC.</p>}
          </div>
        )
      })()}

      {avisoContrato && (
        <p className="rounded-xl bg-amber-400/15 px-4 py-2.5 text-sm font-semibold text-amber-600">{avisoContrato}</p>
      )}

      {/* Sub-formulario del contratante "grupo específico" (se habilita solo con ese contrato) */}
      {grupo && (
        <div className="card border-2 border-brand-300 p-5 sm:p-6">
          <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-wide text-brand-600">Contratante · Grupo específico usuarios-particulares</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo documento">
              <Select value={ocasional.tipo_documento} onChange={(v) => setOc('tipo_documento', v)} options={TIPOS_DOC} />
            </Field>
            <Field label={grupoEsNit ? 'Documento' : 'Cédula / Documento *'}><input className={`input${!String(ocasional.documento || '').trim() ? ' ring-2 ring-coral-400' : ''}`} value={ocasional.documento} onChange={(e) => setOc('documento', e.target.value)} placeholder="N° de documento" /></Field>
            <Field label={grupoEsNit ? 'Nombre' : 'Nombre *'} className="sm:col-span-2"><input className={`input${!String(ocasional.nombre || '').trim() ? ' ring-2 ring-coral-400' : ''}`} value={ocasional.nombre} onChange={(e) => setOc('nombre', e.target.value)} placeholder="Nombre completo del contratante" /></Field>
            <Field label={grupoEsNit ? 'Dirección' : 'Dirección *'}><input className={`input${!grupoEsNit && !String(ocasional.direccion || '').trim() ? ' ring-2 ring-coral-400' : ''}`} value={ocasional.direccion} onChange={(e) => setOc('direccion', e.target.value)} placeholder="Dirección" /></Field>
            <Field label={grupoEsNit ? 'Teléfono' : 'Teléfono *'}><input className={`input${!grupoEsNit && !String(ocasional.telefono || '').trim() ? ' ring-2 ring-coral-400' : ''}`} value={ocasional.telefono} onChange={(e) => setOc('telefono', e.target.value)} placeholder="Teléfono" /></Field>
          </div>
          {grupoParticularFalta && (
            <p className="mt-3 rounded-lg bg-coral-400/15 px-3 py-2 text-sm font-semibold text-coral-500">⚠️ Faltan datos del contratante particular (en rojo): nombre, cédula, dirección y teléfono son obligatorios para generar el FUEC.</p>
          )}

          {/* Si el contratante tiene NIT (empresa), se piden AUTOMÁTICAMENTE los datos del responsable. */}
          {grupoEsNit && (
            <div className="mt-4 rounded-xl bg-brand-50 p-4">
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-brand-600">Datos del responsable del contrato</p>
              <p className="mb-3 text-xs text-ink-soft">Como el contratante tiene <b>NIT</b> (empresa), indica la persona responsable. Son <b>obligatorios</b> para guardar.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nombre del responsable *"><input className={`input${!String(ocasional.resp_nombre || '').trim() ? ' ring-2 ring-coral-400' : ''}`} value={ocasional.resp_nombre} onChange={(e) => setOc('resp_nombre', e.target.value)} placeholder="Nombre completo del responsable" /></Field>
                <Field label="Cédula del responsable *"><input className={`input${!String(ocasional.resp_cedula || '').trim() ? ' ring-2 ring-coral-400' : ''}`} value={ocasional.resp_cedula} onChange={(e) => setOc('resp_cedula', e.target.value)} placeholder="N° de cédula del responsable" /></Field>
              </div>
              {(!String(ocasional.resp_nombre || '').trim() || !String(ocasional.resp_cedula || '').trim()) && (
                <p className="mt-3 rounded-lg bg-coral-400/15 px-3 py-2 text-sm font-semibold text-coral-500">⚠️ Faltan los datos del responsable (en rojo). Son obligatorios para generar el FUEC.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Itinerario */}
      <div className="card p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-brand-500" />🗺️ Itinerario (origen – destino)</h2>
        <div className="grid gap-3 sm:grid-cols-4">
          <div><label className="label">Depto origen</label>
            <select className="input uppercase" value={it.depto_origen} disabled={form.itinerarios.length >= 1} onChange={(e) => setIt({ ...it, depto_origen: e.target.value, ciudad_origen: '' })}>
              <option value="">Seleccione…</option>{DEPARTAMENTOS_NOMBRES.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <div><label className="label">Ciudad origen</label>
            <select className="input uppercase" value={it.ciudad_origen} onChange={(e) => setIt({ ...it, ciudad_origen: e.target.value })} disabled={!it.depto_origen || form.itinerarios.length >= 1}>
              <option value="">Seleccione…</option>{ciudadesDe(it.depto_origen).map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div><label className="label">Depto destino</label>
            <select className="input uppercase" value={it.depto_destino} disabled={form.itinerarios.length >= 1} onChange={(e) => setIt({ ...it, depto_destino: e.target.value, ciudad_destino: '' })}>
              <option value="">Seleccione…</option>{DEPARTAMENTOS_NOMBRES.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <div><label className="label">Ciudad destino</label>
            <div className="flex gap-2">
              <select className="input uppercase" value={it.ciudad_destino} onChange={(e) => setIt({ ...it, ciudad_destino: e.target.value })} disabled={!it.depto_destino || form.itinerarios.length >= 1}>
                <option value="">Seleccione…</option>{ciudadesDe(it.depto_destino).map((c) => <option key={c}>{c}</option>)}
              </select>
              <button type="button" onClick={addItinerario} disabled={form.itinerarios.length >= 1} className="btn-accent !px-3 disabled:opacity-40">+</button>
            </div>
          </div>
        </div>
        {form.itinerarios.length >= 1 && <p className="mt-2 text-xs text-ink-faint">Solo se permite un origen y destino. Para cambiarlo, quita el actual con la ✕.</p>}
        {form.itinerarios.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1">
            {form.itinerarios.map((i, idx) => (
              <li key={idx} className="flex items-center justify-between rounded-lg bg-cloud px-3 py-2 text-sm">
                <span className="font-semibold uppercase text-ink">{i.ciudad_origen} → {i.ciudad_destino}</span>
                <button onClick={() => quitar('itinerarios', idx)} className="text-ink-faint hover:text-coral-500">✕</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          <label className="label">Descripción de recorrido (opcional)</label>
          <textarea className="input h-16" value={form.descripcion_recorrido} onChange={(e) => set('descripcion_recorrido', e.target.value)} placeholder="Texto adicional. El origen y destino ya salen del itinerario de arriba." />
          <p className="mt-1 text-xs text-ink-faint">El origen → destino se toma del itinerario. Aquí solo va texto extra (ej. “Y viceversa”).</p>
        </div>
      </div>

      {/* Estrategia + vigencia */}
      <div className="card p-5">
        <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-brand-500" />📅 Estrategia y vigencia</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Estrategia comercial</label>
            <select className="input" value={form.estrategia_comercial} onChange={(e) => set('estrategia_comercial', e.target.value)}>
              {ESTRATEGIAS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </div>
          <div><label className="label">Con</label>
            <select className="input" value={form.estrategia_con} onChange={(e) => set('estrategia_con', e.target.value)}>
              <option>NO APLICA</option>
              {transportadoras.map((t) => <option key={t.id} value={nombreTransportadora(t)}>{nombreTransportadora(t)}</option>)}
            </select>
          </div>
          <div><label className="label">Vigencia — fecha inicial</label><FechaInput value={form.vigencia_inicio} onChange={(v) => set('vigencia_inicio', v)} /></div>
          <div><label className="label">Vigencia — fecha vencimiento</label><FechaInput value={form.vigencia_fin} onChange={(v) => set('vigencia_fin', v)} /></div>
        </div>
      </div>

      {limiteHijo && (
        <p className="rounded-xl bg-coral-400/15 px-4 py-2.5 text-sm font-medium text-coral-500">
          ⛔ Este contrato maestro llegó al límite de <b>9999</b> FUEC (contrato hijo). No se pueden generar más con este contrato.
        </p>
      )}
      {forzarNuevo && !limiteHijo && (
        <p className="rounded-xl bg-amber-100 px-4 py-2.5 text-sm font-medium text-amber-700">
          ⏰ El plazo para modificar este FUEC venció (solo hasta la medianoche del día en que se creó). Si continúas, se generará un <b>FUEC nuevo</b>.
        </p>
      )}
      {validacion.bloqueos.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl bg-coral-400/15 p-4 text-sm text-coral-500">
          <b>⛔ No se puede generar el FUEC:</b>
          <ul className="list-disc pl-5">{validacion.bloqueos.map((b, i) => <li key={i}>{b}</li>)}</ul>
        </div>
      )}
      {faltanDatos.length > 0 && (
        <p className="rounded-xl bg-amber-100 px-4 py-2.5 text-sm font-medium text-amber-700">
          ⚠️ Aún no puedes generar el FUEC. Faltan por llenar: <b>{faltanDatos.join(', ')}</b>.
        </p>
      )}
      {faltaNumeracionEmpresa && (
        <p className="rounded-xl bg-amber-100 px-4 py-2.5 text-sm font-medium text-amber-700">
          ⚠️ Esta empresa aún no tiene completos sus datos de habilitación (Dirección Territorial, resolución y año). Complétalos en <b>Empresas</b> para que el número del FUEC salga correcto.
        </p>
      )}
      {msg && <p className="rounded-xl bg-coral-400/15 px-4 py-2.5 text-sm font-medium text-coral-500">{msg}</p>}

      {/* Botones de acción */}
      <div className="mt-1 flex flex-col gap-2.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {/* Siempre: Guardar nuevo FUEC */}
          <button
            className="btn-accent w-full justify-center py-3 text-base font-bold shadow-sm sm:w-auto sm:min-w-[240px]"
            onClick={() => guardar(true, 'nuevo')}
            disabled={busy || validacion.bloqueos.length > 0 || limiteHijo || faltanDatos.length > 0 || grupoRespFalta || grupoParticularFalta}
          >
            {busy ? 'Procesando…' : '📄 Guardar nuevo FUEC'}
          </button>
          {/* Al editar o duplicar: Editar y guardar (sobre el original) */}
          {modoEditarODuplicar && permiteEditarExistente && (
            <button
              className="btn-primary w-full justify-center py-3 text-base font-bold shadow-sm sm:w-auto sm:min-w-[240px]"
              onClick={() => guardar(true, 'editar')}
              disabled={busy || validacion.bloqueos.length > 0 || faltanDatos.length > 0 || grupoRespFalta || grupoParticularFalta}
            >
              {busy ? 'Procesando…' : '✏️ Editar y guardar'}
            </button>
          )}
        </div>
        {/* Retroceder: siempre abajo */}
        <button
          className="btn-ghost w-full justify-center py-2.5 font-semibold"
          onClick={() => onCancel ? onCancel() : navigate('/fuec')}
          disabled={busy}
        >
          ← Retroceder
        </button>
      </div>
    </div>
  )
}

// Campos obligatorios para generar un FUEC.
function camposFaltantesFuec(form, vehiculo) {
  const falta = []
  if (!vehiculo) falta.push('Vehículo (placa)')
  if (!form.conductores.length) falta.push('Al menos un conductor')
  if (!form.contratantes.length) falta.push('Al menos un contratante')
  // Datos del contratante obligatorios (excepto "grupo específico", que tiene su propio formulario).
  const cont = form.contratantes[0]
  if (cont && !cont.es_grupo) {
    if (!String(cont.nombre || '').trim()) falta.push('Nombre del contratante')
    if (!String(cont.documento || '').trim()) falta.push('NIT/Documento del contratante')
    if (!String(cont.resp_direccion || '').trim()) falta.push('Dirección del contratante')
    if (!String(cont.resp_telefono || '').trim()) falta.push('Teléfono del contratante')
    if (!String(cont.resp_nombre || '').trim()) falta.push('Responsable del contratante')
    if (!String(cont.resp_cedula || '').trim()) falta.push('Cédula del responsable')
  }
  if (!String(form.objeto_contrato || '').trim()) falta.push('Objeto del contrato')
  if (!String(form.origen_destino || '').trim() && !form.itinerarios.length) falta.push('Itinerario (origen – destino)')
  if (!form.vigencia_inicio) falta.push('Vigencia — fecha inicial')
  if (!form.vigencia_fin) falta.push('Vigencia — fecha vencimiento')
  return falta
}

function Dato({ k, v }) { return <div><span className="text-xs text-ink-faint">{k}: </span><span className="font-semibold text-ink">{v || '—'}</span></div> }

function Field({ label, children, className = '' }) {
  return <div className={className}><span className="label">{label}</span>{children}</div>
}
function Select({ value, onChange, options }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Seleccione…</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  )
}

function ListaCard({ titulo, sel, items, render, onQuitar, children }) {
  return (
    <div className="card p-5">
      <h2 className="mb-4 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-brand-600"><span className="h-4 w-1.5 rounded-full bg-brand-500" />{titulo}</h2>
      {sel}
      {items.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {items.map((x, i) => (
            <li key={i} className="flex items-center justify-between rounded-lg bg-cloud px-3 py-2 text-sm">
              <span className="font-semibold text-ink">{render(x)}</span>
              <button onClick={() => onQuitar(i)} className="text-ink-faint hover:text-coral-500">✕</button>
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  )
}

// Buscador desplegable: escribe para filtrar (nombre o cédula) o abre la lista.
function Picker({ value, onChange, onAdd, options, placeholder }) {
  const [abierto, setAbierto] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef(null)
  const nameRef = useRef(`buscar_${Math.random().toString(36).slice(2)}`)
  const sel = options.find((o) => String(o.id) === String(value))
  const texto = abierto ? q : (sel ? sel.label : '')
  const filtradas = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options
  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) { setAbierto(false); setQ('') } }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  return (
    <div className="flex gap-2">
      <div className="relative flex-1" ref={ref}>
        <input className="input w-full pr-8" value={texto} placeholder={placeholder}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} name={nameRef.current}
          onFocus={() => { setAbierto(true); setQ('') }}
          onChange={(e) => { setQ(e.target.value); setAbierto(true); if (value) onChange('') }} />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint">▾</span>
        {abierto && (
          <div className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-cloud-line bg-white py-1 shadow-card">
            {filtradas.map((o) => (
              <button key={o.id} type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onChange(o.id); setAbierto(false); setQ('') }}
                className={`block w-full px-3 py-2 text-left text-sm hover:bg-cloud ${String(o.id) === String(value) ? 'bg-brand-50 font-bold text-brand-600' : 'text-ink'}`}>{o.label}</button>
            ))}
            {filtradas.length === 0 && <p className="px-3 py-2 text-sm text-ink-faint">Sin resultados</p>}
          </div>
        )}
      </div>
      {onAdd && <button type="button" onClick={onAdd} className="btn-accent !px-3">+</button>}
    </div>
  )
}
