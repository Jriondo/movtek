// Edge Function: avisa por push a los usuarios de MANTENIMIENTO de una empresa
// que se creó un mantenimiento nuevo. La llama la plataforma al guardar uno.
// Reutiliza las mismas llaves VAPID.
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

// Verifica que quien llama sea el superadmin (usuarios.rol='admin') o miembro de la empresa.
async function llamanteAutorizado(supabase: any, req: Request, empresa_id: string): Promise<boolean> {
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return false
    const { data } = await supabase.auth.getUser(token)
    const email = (data?.user?.email || '').toLowerCase()
    if (!email) return false
    const { data: us } = await supabase.from('usuarios').select('rol,empresa_id,estado').ilike('email', email)
    const activos = (us || []).filter((u: any) => (u.estado || 'activo') !== 'inactivo')
    return activos.some((u: any) => u.rol === 'admin')
        || activos.some((u: any) => String(u.empresa_id) === String(empresa_id))
  } catch { return false }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { empresa_id, placa, tipo, descripcion, fecha } = await req.json().catch(() => ({}))
    if (!empresa_id) return new Response(JSON.stringify({ ok: false, error: 'falta empresa_id' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } })

    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT') || 'mailto:soporte@movtek.app',
      Deno.env.get('VAPID_PUBLIC')!,
      Deno.env.get('VAPID_PRIVATE')!,
    )
    const supabase = createClient(url, key)

    // Seguridad: solo superadmin o miembro de ESA empresa puede avisar.
    if (!(await llamanteAutorizado(supabase, req, empresa_id)))
      return new Response(JSON.stringify({ ok: false, error: 'no autorizado' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } })

    // Correos de los usuarios de mantenimiento (activos) de la empresa.
    const { data: us } = await supabase.from('usuarios')
      .select('email,rol,estado').eq('empresa_id', empresa_id).eq('rol', 'mantenimiento')
    const correos = new Set((us || [])
      .filter((u: any) => (u.estado || 'activo') !== 'inactivo' && u.email)
      .map((u: any) => String(u.email).toLowerCase()))

    // Datos de marca para el texto y el ícono.
    const { data: e } = await supabase.from('empresas').select('slug,logo_url,nombre').eq('id', empresa_id).single()
    const slug = e?.slug || '', logo = e?.logo_url || '', nombreEmp = e?.nombre || ''

    // Suscripciones de esos correos en esta empresa.
    const { data: subs } = await supabase.from('push_subscriptions').select('*').eq('empresa_id', empresa_id)
    const destino = (subs || []).filter((s: any) => s.user_email && correos.has(String(s.user_email).toLowerCase()))

    const detalle = [placa, tipo].filter(Boolean).join(' · ')
    const payload = JSON.stringify({
      title: nombreEmp ? `${nombreEmp} · Nuevo mantenimiento` : 'Nuevo mantenimiento',
      body: `${detalle ? detalle + '. ' : ''}${descripcion ? descripcion + '. ' : ''}${fecha ? `Programado para el ${fecha}. ` : ''}Abre la ficha para verlo.`,
      url: slug ? `/e/${slug}/mantenimiento` : '/mantenimiento',
      icon: logo || undefined,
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
    return new Response(JSON.stringify({ ok: true, enviados, limpiados, destinatarios: correos.size }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
  }
})
