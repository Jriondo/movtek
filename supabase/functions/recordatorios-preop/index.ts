// Edge Function: recuerda la preoperacional del día a los conductores que aún no la han
// hecho. Avisa por DOS canales:
//   · CORREO (Resend): llega a cualquier teléfono (recomendado; el push no funciona en el APK WebView).
//   · PUSH: para quienes abrieron la app en Chrome/PWA y activaron avisos.
// Se programa con cron (ver supabase/recordatorios.sql).
//
// Secrets (Supabase -> Edge Functions -> Secrets):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (los pone Supabase)
//   VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (llaves push)
//   RESEND_API_KEY, MAIL_FROM                  (correo; los mismos de los otros avisos)

import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

// Fecha de HOY en hora Colombia (UTC-5), formato YYYY-MM-DD.
function hoyColombia(): string {
  const ahora = new Date()
  const col = new Date(ahora.getTime() - 5 * 60 * 60 * 1000)
  return col.toISOString().slice(0, 10)
}
const esc = (s: string) => String(s || '').replace(/[&<>"]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

Deno.serve(async () => {
  const url = Deno.env.get('SUPABASE_URL')!
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const vapidPublic = Deno.env.get('VAPID_PUBLIC')!
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE')!
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:soporte@movtek.app'
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
  const MAIL_FROM = Deno.env.get('MAIL_FROM') || 'Movtek <onboarding@resend.dev>'

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)
  const supabase = createClient(url, key)

  const hoy = hoyColombia()

  // Conductores que YA hicieron algo hoy (preoperacional, taller o descanso).
  const { data: hechos } = await supabase.from('preoperacionales').select('conductor_id').eq('fecha', hoy)
  const yaHicieron = new Set((hechos || []).map((r: any) => String(r.conductor_id)))

  // Empresas (marca y texto).
  const { data: empresas } = await supabase.from('empresas').select('id,nombre,slug,logo_url,color_primario')
  const empById: Record<string, any> = {}
  for (const e of empresas || []) empById[String(e.id)] = e

  // ---------- PUSH (solo quienes activaron en Chrome/PWA) ----------
  const { data: subs } = await supabase.from('push_subscriptions').select('*')
  let enviadosPush = 0, limpiados = 0
  for (const s of subs || []) {
    if (s.conductor_id && yaHicieron.has(String(s.conductor_id))) continue
    const emp = empById[String(s.empresa_id)]
    const slug = emp?.slug || ''
    const payload = JSON.stringify({
      title: emp?.nombre || 'Preoperacional pendiente',
      body: `Recuerda hacer la preoperacional de hoy en ${emp?.nombre || 'tu empresa'}.`,
      url: slug ? `/e/${slug}/app` : '/',
      icon: emp?.logo_url || undefined,
    })
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
      enviadosPush++
    } catch (err: any) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        limpiados++
      }
    }
  }

  // ---------- CORREO (llega a cualquier teléfono) ----------
  let enviadosMail = 0
  if (RESEND_API_KEY) {
    // Conductores que SÍ manejan: asignados a un vehículo activo (para no escribir a quien no tiene vehículo).
    const { data: vehs } = await supabase.from('vehiculos').select('conductores_asignados').eq('estado', 'activo')
    const conVehiculo = new Set<string>()
    for (const v of vehs || []) for (const c of (v.conductores_asignados || [])) if (c?.id) conVehiculo.add(String(c.id))

    const { data: conds } = await supabase.from('conductores').select('id,correo,empresa_id,estado')
    for (const c of conds || []) {
      if (!c.correo) continue
      if ((c.estado || 'activo') === 'inactivo') continue
      if (yaHicieron.has(String(c.id))) continue
      if (!conVehiculo.has(String(c.id))) continue
      const emp = empById[String(c.empresa_id)]
      const nombreEmp = emp?.nombre || 'tu empresa'
      const slug = emp?.slug || ''
      const color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(emp?.color_primario || '') ? emp.color_primario : '#16a34a'
      const logo = /^https?:\/\//i.test(emp?.logo_url || '') ? emp.logo_url : ''
      const logoHtml = logo
        ? `<img src="${esc(logo)}" alt="${esc(nombreEmp)}" style="max-height:52px;max-width:200px;height:auto;margin:0 0 18px;display:block">`
        : `<p style="margin:0 0 18px;font-size:18px;font-weight:bold;color:${color}">${esc(nombreEmp)}</p>`
      const link = (slug ? `https://${slug}.movtek.co` : 'https://movtek.co') + '/app'
      const html = `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#1a1830">
  <div style="max-width:560px;margin:0 auto;padding:20px 22px;font-size:15px;line-height:1.55">
    ${logoHtml}
    <p style="margin:0 0 14px">Hola,</p>
    <p style="margin:0 0 6px"><strong style="font-size:16px">Recuerda tu preoperacional de hoy</strong></p>
    <p style="margin:0 0 16px;color:#33313f">Aún no has registrado la preoperacional de hoy (${hoy}). Entra a la app y regístrala antes de salir.</p>
    <p style="margin:0 0 16px">Puedes hacerlo aquí: <a href="${esc(link)}" style="color:${color};font-weight:bold">${esc(link)}</a></p>
    <p style="margin:0;color:#45435a">Gracias,<br>${esc(nombreEmp)}</p>
    <hr style="border:none;border-top:1px solid #ececf3;margin:18px 0 10px">
    <p style="margin:0;font-size:12px;color:#9a98ac">Mensaje automático de ${esc(nombreEmp)} · plataforma Movtek.</p>
  </div>
</body></html>`
      const text = `Hola,

Recuerda tu preoperacional de hoy

Aún no has registrado la preoperacional de hoy (${hoy}). Entra a la app y regístrala antes de salir.

${link}

— Mensaje automático de ${nombreEmp} · plataforma Movtek.`
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: MAIL_FROM, to: [String(c.correo).toLowerCase()], reply_to: 'avisos@movtek.co',
            subject: `Preoperacional pendiente · ${nombreEmp}`, html, text,
            headers: { 'X-Entity-Ref-ID': crypto.randomUUID() },
          }),
        })
        if (res.ok) enviadosMail++
      } catch { /* continúa con los demás */ }
    }
  }

  return new Response(JSON.stringify({ ok: true, fecha: hoy, enviadosPush, enviadosMail, limpiados }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
