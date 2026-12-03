// Edge Function: avisa por push al celular del ADMINISTRADOR / OPERATIVO de una empresa
// cuando un propietario o conductor sube un documento que queda PENDIENTE de aprobación.
// La llama la plataforma/app al crear el documento. Reutiliza las mismas llaves VAPID.
//
// Secrets necesarios (ya configurados): VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.

import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Roles que revisan/aprueban documentos (a ellos les llega el aviso).
const ROLES_GESTION = ['admin', 'admin_empresa', 'operativo']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { empresa_id, placa, tipo_label, subido_por } = await req.json().catch(() => ({}))
    if (!empresa_id) {
      return new Response(JSON.stringify({ ok: false, error: 'falta empresa_id' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } })
    }

    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT') || 'mailto:soporte@movtek.app',
      Deno.env.get('VAPID_PUBLIC')!,
      Deno.env.get('VAPID_PRIVATE')!,
    )
    const supabase = createClient(url, key)

    // Marca de la empresa (para el título e ícono de la notificación).
    const { data: e } = await supabase.from('empresas').select('slug,logo_url,nombre').eq('id', empresa_id).single()
    const logo = e?.logo_url || '', nombreEmp = e?.nombre || ''

    // Correos de quienes gestionan documentos en ESTA empresa (admin de empresa y operativo).
    const { data: gestores } = await supabase.from('usuarios').select('email,rol,estado').eq('empresa_id', empresa_id)
    const emails = new Set(
      (gestores || [])
        .filter((u: any) => ROLES_GESTION.includes(u.rol) && (u.estado || 'activo') !== 'inactivo')
        .map((u: any) => String(u.email || '').toLowerCase())
        .filter(Boolean),
    )
    if (!emails.size) return new Response(JSON.stringify({ ok: true, enviados: 0, motivo: 'sin-gestores' }), { headers: { ...cors, 'Content-Type': 'application/json' } })

    // Suscripciones de esos gestores (no las de conductores: esas tienen conductor_id).
    const { data: subs } = await supabase.from('push_subscriptions').select('*').is('conductor_id', null)
    const destino = (subs || []).filter((s: any) => emails.has(String(s.user_email || '').toLowerCase()))
    if (!destino.length) return new Response(JSON.stringify({ ok: true, enviados: 0, motivo: 'sin-dispositivos' }), { headers: { ...cors, 'Content-Type': 'application/json' } })

    const quien = subido_por ? String(subido_por) : 'Un usuario'
    const detalle = [placa, tipo_label].filter(Boolean).join(' · ')
    const payload = JSON.stringify({
      title: nombreEmp ? `${nombreEmp} · Documento por revisar` : 'Documento por revisar',
      body: `${quien} subió un documento${detalle ? ` (${detalle})` : ''} que espera tu aprobación.`,
      url: '/vehiculos',
      icon: logo || undefined,
      tag: 'doc-pendiente',
    })

    let enviados = 0, limpiados = 0
    for (const s of destino) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
        enviados++
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
          limpiados++
        }
      }
    }
    return new Response(JSON.stringify({ ok: true, enviados, limpiados }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
  }
})
