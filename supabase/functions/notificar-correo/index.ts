// Edge Function: envía un correo de aviso (con la marca de la empresa) usando Resend.
// La usa la plataforma para avisos de mantenimiento, rutas y documentos.
//
// Secrets necesarios (ya configurados para los correos de la plataforma):
//   RESEND_API_KEY   -> API key de Resend
//   MAIL_FROM        -> remitente (ej. "Movtek <avisos@tudominio.com>")
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.

import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const esc = (s: string) => String(s || '').replace(/[&<>"]/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

// Verifica que quien llama sea el superadmin (usuarios.rol='admin') o un miembro
// de la empresa indicada. Evita que un usuario de otra empresa dispare correos
// con la marca ajena (abuso / phishing desde el dominio verificado).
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
    const { empresa_id, roles, conductor_id, asunto, titulo, cuerpo, enlace } =
      await req.json().catch(() => ({}))
    if (!empresa_id) return new Response(JSON.stringify({ ok: false, error: 'falta empresa_id' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } })

    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
    const MAIL_FROM = Deno.env.get('MAIL_FROM') || 'Movtek <onboarding@resend.dev>'
    if (!RESEND_API_KEY) return new Response(JSON.stringify({ ok: false, error: 'falta RESEND_API_KEY' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
    const supabase = createClient(url, key)

    // Seguridad: solo superadmin o miembro de ESA empresa puede enviar.
    if (!(await llamanteAutorizado(supabase, req, empresa_id)))
      return new Response(JSON.stringify({ ok: false, error: 'no autorizado' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } })

    // Reúne los correos de destino (siempre derivados de la propia empresa).
    const destino = new Set<string>()
    if (Array.isArray(roles) && roles.length) {
      const { data: us } = await supabase.from('usuarios')
        .select('email,rol,estado').eq('empresa_id', empresa_id).in('rol', roles)
      for (const u of us || []) {
        if (u.email && (u.estado || 'activo') !== 'inactivo') destino.add(String(u.email).toLowerCase())
      }
    }
    if (conductor_id) {
      const { data: c } = await supabase.from('conductores').select('correo').eq('id', conductor_id).single()
      if (c?.correo) destino.add(String(c.correo).toLowerCase())
    }
    const lista = [...destino]
    if (!lista.length) return new Response(JSON.stringify({ ok: true, enviados: 0, nota: 'sin destinatarios con correo' }), { headers: { ...cors, 'Content-Type': 'application/json' } })

    // Marca de la empresa.
    const { data: e } = await supabase.from('empresas').select('slug,logo_url,nombre,color_primario').eq('id', empresa_id).single()
    const slug = e?.slug || '', nombreEmp = e?.nombre || 'Movtek'
    const color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(e?.color_primario || '') ? e!.color_primario : '#16a34a'
    // Logo: solo si es una URL pública absoluta (los clientes de correo no cargan rutas relativas).
    const logo = /^https?:\/\//i.test(e?.logo_url || '') ? e!.logo_url : ''
    const logoHtml = logo
      ? `<img src="${esc(logo)}" alt="${esc(nombreEmp)}" width="auto" style="max-height:52px;max-width:200px;height:auto;margin:0 0 18px;display:block">`
      : `<p style="margin:0 0 18px;font-size:18px;font-weight:bold;color:${color}">${esc(nombreEmp)}</p>`
    const base = slug ? `https://${slug}.movtek.co` : 'https://movtek.co'
    const link = `${base}${enlace || '/'}`
    const tit = titulo || 'Aviso'
    const cue = cuerpo || ''

    // Diseño sencillo y "transaccional" (texto, sin banner ni botón grande): así Gmail
    // lo trata como un mensaje normal y tiende a dejarlo en la bandeja Principal.
    const html = `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#1a1830">
  <div style="max-width:560px;margin:0 auto;padding:20px 22px;font-size:15px;line-height:1.55">
    ${logoHtml}
    <p style="margin:0 0 14px">Hola,</p>
    <p style="margin:0 0 6px"><strong style="font-size:16px">${esc(tit)}</strong></p>
    <p style="margin:0 0 16px;color:#33313f">${esc(cue)}</p>
    <p style="margin:0 0 16px">Puedes verlo aquí: <a href="${esc(link)}" style="color:${color};font-weight:bold">${esc(link)}</a></p>
    <p style="margin:0;color:#45435a">Gracias,<br>${esc(nombreEmp)}</p>
    <hr style="border:none;border-top:1px solid #ececf3;margin:18px 0 10px">
    <p style="margin:0;font-size:12px;color:#9a98ac">Mensaje automático de ${esc(nombreEmp)} · plataforma Movtek.</p>
  </div>
</body></html>`

    const text = `Hola,

${tit}

${cue}

Puedes verlo aquí: ${link}

Gracias,
${nombreEmp}

— Mensaje automático de ${nombreEmp} · plataforma Movtek.`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: lista,
        reply_to: 'avisos@movtek.co',
        subject: `${asunto || 'Aviso'} · ${nombreEmp}`,
        html,
        text,
        // Encabezado único por correo: así Gmail NO los agrupa como un hilo de respuestas,
        // sino que cada aviso llega como un mensaje nuevo e individual.
        headers: { 'X-Entity-Ref-ID': crypto.randomUUID() },
      }),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) return new Response(JSON.stringify({ ok: false, error: out?.message || 'resend', detalle: out }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } })
    return new Response(JSON.stringify({ ok: true, enviados: lista.length }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
  }
})
