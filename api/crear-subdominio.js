// ============================================================================
//  Crea el subdominio de una empresa de forma AUTOMÁTICA:
//    1) Cloudflare: registro CNAME  <slug>  ->  cname.vercel-dns.com  (DNS only)
//    2) Vercel:     agrega  <slug>.movtek.co  al proyecto (Production)
//
//  Protegido: solo el SUPERADMINISTRADOR (rol 'admin' en Supabase) puede llamarlo.
//
//  Variables de entorno necesarias en Vercel (Settings → Environment Variables):
//    CLOUDFLARE_API_TOKEN   (token con permiso Zone → DNS → Edit en movtek.co)
//    CLOUDFLARE_ZONE_ID     (ID de la zona movtek.co)
//    VERCEL_TOKEN           (token de la cuenta de Vercel)
//    VERCEL_PROJECT_ID      (ID del proyecto movtek, prj_...)
//    VERCEL_TEAM_ID         (opcional; solo si el proyecto está en un equipo)
//  (Ya existentes) VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
// ============================================================================

const DOMINIO = 'movtek.co'
const CNAME_DESTINO = 'cname.vercel-dns.com'

const slugOk = (s) => /^[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?$/.test(s)

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'metodo' }); return }

  const slug = (req.body?.slug || '').toString().trim().toLowerCase()
  if (!slugOk(slug)) { res.status(400).json({ ok: false, error: 'slug-invalido' }); return }

  // ---------- 1) Autorización: debe ser el superadministrador ----------
  const SUPA_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const SUPA_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token || !SUPA_URL || !SUPA_KEY) { res.status(401).json({ ok: false, error: 'no-auth' }); return }
  try {
    const ru = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SUPA_KEY, Authorization: `Bearer ${token}` } })
    const u = await ru.json()
    const email = (u?.email || '').toLowerCase()
    if (!email) { res.status(401).json({ ok: false, error: 'sesion' }); return }
    const rr = await fetch(`${SUPA_URL}/rest/v1/usuarios?select=rol&email=ilike.${encodeURIComponent(email)}`, {
      headers: { apikey: SUPA_KEY, Authorization: `Bearer ${token}` },
    })
    const rows = await rr.json()
    const esAdmin = Array.isArray(rows) && rows.some((x) => x.rol === 'admin')
    if (!esAdmin) { res.status(403).json({ ok: false, error: 'solo-admin' }); return }
  } catch { res.status(401).json({ ok: false, error: 'auth-fallo' }); return }

  // ---------- 2) Configuración de Cloudflare / Vercel ----------
  const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN
  const CF_ZONE = process.env.CLOUDFLARE_ZONE_ID
  const VC_TOKEN = process.env.VERCEL_TOKEN
  const VC_PROJECT = process.env.VERCEL_PROJECT_ID
  const VC_TEAM = process.env.VERCEL_TEAM_ID || ''
  if (!CF_TOKEN || !CF_ZONE || !VC_TOKEN || !VC_PROJECT) {
    res.status(200).json({ ok: false, error: 'falta-config' }); return
  }

  const dominio = `${slug}.${DOMINIO}`
  const pasos = { cloudflare: false, vercel: false }
  const avisos = []

  // ---------- 3) Cloudflare: crear el CNAME (idempotente) ----------
  try {
    const cr = await fetch(`https://api.cloudflare.com/client/v4/zones/${CF_ZONE}/dns_records`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${CF_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'CNAME', name: slug, content: CNAME_DESTINO, proxied: false, ttl: 1 }),
    })
    const cj = await cr.json()
    if (cj.success) pasos.cloudflare = true
    else if ((cj.errors || []).some((e) => e.code === 81053 || e.code === 81057 || /already exists/i.test(e.message || ''))) {
      pasos.cloudflare = true; avisos.push('El registro DNS ya existía.')
    } else {
      avisos.push('Cloudflare: ' + ((cj.errors || [])[0]?.message || 'no se pudo crear el DNS'))
    }
  } catch (e) { avisos.push('Cloudflare: ' + (e?.message || 'error de red')) }

  // ---------- 4) Vercel: agregar el dominio al proyecto (idempotente) ----------
  try {
    const q = VC_TEAM ? `?teamId=${encodeURIComponent(VC_TEAM)}` : ''
    const vr = await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(VC_PROJECT)}/domains${q}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${VC_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: dominio }),
    })
    const vj = await vr.json().catch(() => ({}))
    if (vr.ok) pasos.vercel = true
    else if (/already|exists|in use|domain_already/i.test(JSON.stringify(vj))) {
      pasos.vercel = true; avisos.push('El dominio ya estaba en Vercel.')
    } else {
      avisos.push('Vercel: ' + (vj?.error?.message || 'no se pudo agregar el dominio'))
    }
  } catch (e) { avisos.push('Vercel: ' + (e?.message || 'error de red')) }

  const ok = pasos.cloudflare && pasos.vercel
  res.status(200).json({ ok, dominio, pasos, avisos })
}
