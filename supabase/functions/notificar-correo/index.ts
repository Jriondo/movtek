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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { empresa_id, roles, conductor_id, correos, asunto, titulo, cuerpo, enlace } =
      await req.json().catch(() => ({}))
    if (!empresa_id) return new Response(JSON.stringify({ ok: false, error: 'falta empresa_id' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } })

    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
    const MAIL_FROM = Deno.env.get('MAIL_FROM') || 'Movtek <onboarding@resend.dev>'
    if (!RESEND_API_KEY) return new Response(JSON.stringify({ ok: false, error: 'falta RESEND_API_KEY' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
    const supabase = createClient(url, key)

    // Reúne los correos de destino.
    const destino = new Set<string>()
    for (const c of (Array.isArray(correos) ? correos : [])) if (c) destino.add(String(c).toLowerCase())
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
    const slug = e?.slug || '', logo = e?.logo_url || '', nombreEmp = e?.nombre || 'Movtek'
    const color = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(e?.color_primario || '') ? e!.color_primario : '#16a34a'
    const base = slug ? `https://${slug}.movtek.co` : 'https://movtek.co'
    const link = `${base}${enlace || '/'}`

    const html = `<!doctype html><html><body style="margin:0;background:#f6f6fc;font-family:Arial,Helvetica,sans-serif;color:#1a1830">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#fff;border:1px solid #e8e6f4;border-radius:16px;overflow:hidden">
      <div style="background:${color};padding:18px 24px;color:#fff">
        ${logo ? `<img src="${esc(logo)}" alt="${esc(nombreEmp)}" style="max-height:34px;max-width:170px;object-fit:contain">` : `<strong style="font-size:18px">${esc(nombreEmp)}</strong>`}
      </div>
      <div style="padding:24px">
        <h1 style="margin:0 0 10px;font-size:20px">${esc(titulo || 'Aviso')}</h1>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:#45435a">${esc(cuerpo || '')}</p>
        <a href="${esc(link)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;font-size:15px">Abrir en la plataforma</a>
        <p style="margin:18px 0 0;font-size:12px;color:#8a88a0">Si el botón no abre, copia este enlace:<br>${esc(link)}</p>
      </div>
    </div>
    <p style="text-align:center;font-size:12px;color:#8a88a0;margin:16px 0 0">${esc(nombreEmp)} · enviado por Movtek</p>
  </div>
</body></html>`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: MAIL_FROM,
        to: lista,
        subject: `${asunto || 'Aviso'} · ${nombreEmp}`,
        html,
      }),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) return new Response(JSON.stringify({ ok: false, error: out?.message || 'resend', detalle: out }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } })
    return new Response(JSON.stringify({ ok: true, enviados: lista.length }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } })
  }
})
