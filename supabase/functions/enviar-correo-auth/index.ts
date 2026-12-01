// Edge Function: envía los correos de autenticación (confirmar cuenta, restablecer contraseña, etc.)
// EN ESPAÑOL y con la marca de cada empresa, usando Resend.
// Se conecta como "Send Email Hook" de Supabase Auth.
//
// Secrets que debe tener la función (Supabase → Edge Functions → enviar-correo-auth → Secrets):
//   SEND_EMAIL_HOOK_SECRET  -> el secreto que Supabase genera al crear el hook (formato v1,whsec_...)
//   RESEND_API_KEY          -> API key de Resend
//   MAIL_FROM               -> remitente verificado, ej: "Movtek <no-responder@tudominio.com>"
// (SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY se inyectan solos.)

import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')!
const MAIL_FROM = Deno.env.get('MAIL_FROM') || 'Movtek <onboarding@resend.dev>'
const HOOK_SECRET = (Deno.env.get('SEND_EMAIL_HOOK_SECRET') || '').replace('v1,whsec_', '')

const esc = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Textos en español por tipo de correo.
function contenido(tipo: string, link: string, empresaNombre: string) {
  const m: Record<string, { subject: string; titulo: string; cuerpo: string; boton: string }> = {
    signup: { subject: 'Confirma tu cuenta', titulo: 'Confirma tu cuenta', cuerpo: 'Gracias por registrarte. Para activar tu cuenta y poder ingresar, confirma tu correo:', boton: 'Confirmar mi cuenta' },
    recovery: { subject: 'Restablece tu contraseña', titulo: 'Restablece tu contraseña', cuerpo: 'Recibimos una solicitud para cambiar tu contraseña. Crea una nueva con el botón:', boton: 'Crear nueva contraseña' },
    invite: { subject: 'Te crearon un acceso', titulo: 'Activa tu acceso', cuerpo: 'Tu empresa te creó un usuario. Activa tu cuenta y crea tu contraseña:', boton: 'Activar mi cuenta' },
    magiclink: { subject: 'Tu enlace de acceso', titulo: 'Ingresa a tu cuenta', cuerpo: 'Usa este enlace para ingresar:', boton: 'Ingresar' },
    email_change: { subject: 'Confirma tu nuevo correo', titulo: 'Confirma tu nuevo correo', cuerpo: 'Confirma este correo para usarlo en tu cuenta:', boton: 'Confirmar correo' },
  }
  return m[tipo] || m.signup
}

Deno.serve(async (req) => {
  try {
    const payload = await req.text()
    const headers = Object.fromEntries(req.headers)

    // 1) Verifica que el correo lo pidió Supabase (firma del hook).
    let data: any
    if (HOOK_SECRET) {
      const wh = new Webhook(HOOK_SECRET)
      data = wh.verify(payload, headers)
    } else {
      data = JSON.parse(payload)
    }
    const user = data.user || {}
    const ed = data.email_data || {}
    const tipo = ed.email_action_type || 'signup'

    // 2) Empresa (logo + nombre): primero por el slug del registro; si no, buscando
    //    la empresa del usuario por su correo. Así siempre sale la marca correcta.
    let empresaNombre = 'Movtek'
    let logo = ''
    let color = '#16a34a'
    const traer = async (url: string) => {
      const r = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } })
      return await r.json()
    }
    try {
      let emp: any = null
      // Empresa: 1) la del link de la solicitud (?emp=), 2) la del registro (metadata), 3) por el correo.
      let slug = ''
      const mEmp = (ed.redirect_to || '').match(/[?&]emp=([^&]+)/)
      if (mEmp) slug = decodeURIComponent(mEmp[1])
      if (!slug) slug = (user.user_metadata && user.user_metadata.empresa_slug) || ''
      if (slug) {
        const a = await traer(`${SUPABASE_URL}/rest/v1/empresas?slug=eq.${encodeURIComponent(slug)}&select=nombre,razon_social,logo_url,color_primario&limit=1`)
        if (Array.isArray(a) && a[0]) emp = a[0]
      }
      if (!emp && user.email) {
        const u = await traer(`${SUPABASE_URL}/rest/v1/usuarios?email=ilike.${encodeURIComponent(user.email)}&select=empresa_id&limit=1`)
        const empId = Array.isArray(u) && u[0] && u[0].empresa_id
        if (empId) {
          const a = await traer(`${SUPABASE_URL}/rest/v1/empresas?id=eq.${empId}&select=nombre,razon_social,logo_url,color_primario&limit=1`)
          if (Array.isArray(a) && a[0]) emp = a[0]
        }
      }
      // Si no hay empresa (p. ej. superadministrador de Movtek), usa la marca de Movtek (la maestra).
      if (!emp) {
        let a = await traer(`${SUPABASE_URL}/rest/v1/empresas?slug=eq.movtek&select=nombre,razon_social,logo_url,color_primario&limit=1`)
        if (!(Array.isArray(a) && a[0])) a = await traer(`${SUPABASE_URL}/rest/v1/empresas?es_maestra=is.true&select=nombre,razon_social,logo_url,color_primario&limit=1`)
        if (Array.isArray(a) && a[0]) emp = a[0]
      }
      if (emp) {
        empresaNombre = emp.nombre || emp.razon_social || empresaNombre
        logo = emp.logo_url || ''
        color = emp.color_primario || color
      }
    } catch { /* si falla, se envía con la marca por defecto */ }

    // 3) Enlace de acción (confirmar, restablecer, etc.).
    // El enlace de RESTABLECER apunta a la página (con token_hash) para que se valide por JavaScript:
    // así los escáneres de correo (que NO ejecutan JS) no consumen el token antes que el usuario.
    // Los demás (confirmar cuenta, etc.) usan el verify normal.
    const redir = ed.redirect_to || ''
    const link = tipo === 'recovery'
      ? `${redir}${redir.includes('?') ? '&' : '?'}token_hash=${ed.token_hash}&type=recovery`
      : `${SUPABASE_URL}/auth/v1/verify?token=${ed.token_hash}&type=${tipo}&redirect_to=${encodeURIComponent(redir)}`
    const c = contenido(tipo, link, empresaNombre)

    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111827">
        ${logo ? `<div style="text-align:center;margin-bottom:12px"><img src="${esc(logo)}" alt="${esc(empresaNombre)}" style="max-height:56px;max-width:180px;object-fit:contain"/></div>` : ''}
        <h2 style="text-align:center;color:${esc(color)};margin:4px 0 2px">${esc(empresaNombre)}</h2>
        <h3 style="text-align:center;margin:0 0 16px">${esc(c.titulo)}</h3>
        <p style="font-size:14px;line-height:1.5">Hola,</p>
        <p style="font-size:14px;line-height:1.5">${esc(c.cuerpo)}</p>
        <p style="text-align:center;margin:24px 0">
          <a href="${link}" style="background:${esc(color)};color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">${esc(c.boton)}</a>
        </p>
        <p style="font-size:12px;color:#6b7280;line-height:1.5">Si no solicitaste esto, puedes ignorar este mensaje.</p>
        <p style="font-size:12px;color:#9ca3af;text-align:center;margin-top:24px">${esc(empresaNombre)} · Tecnología Movtek</p>
      </div>`

    // 4) Envía por Resend.
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: [user.email],
        subject: `${c.subject} · ${empresaNombre}`,
        html,
      }),
    })
    if (!res.ok) {
      const t = await res.text()
      return new Response(JSON.stringify({ error: t }), { status: 500, headers: { 'Content-Type': 'application/json' } })
    }
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e?.message || e) }), { status: 401, headers: { 'Content-Type': 'application/json' } })
  }
})
