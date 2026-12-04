// Mapa del sitio (sitemap.xml): lista las páginas públicas para que Google las encuentre.
// Incluye movtek.co y la portada pública de cada empresa (su subdominio).
export default async function handler(req, res) {
  let empresas = []
  try {
    const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
    const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
    if (url && key) {
      // 1) Función pública del directorio (recomendada para anónimos).
      let data = null
      try {
        const r = await fetch(`${url}/rest/v1/rpc/empresas_directorio`, {
          method: 'POST',
          headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: '{}',
        })
        data = await r.json()
      } catch { /* probamos leer la tabla directamente */ }
      // 2) Respaldo: lectura directa de la tabla.
      if (!Array.isArray(data)) {
        const r = await fetch(`${url}/rest/v1/empresas?select=slug,nombre&order=nombre`, {
          headers: { apikey: key, Authorization: `Bearer ${key}` },
        })
        data = await r.json()
      }
      empresas = Array.isArray(data)
        ? data.filter((e) => e && e.slug && (e.nombre || '').toLowerCase() !== 'movtek')
        : []
    }
  } catch { /* si falla, al menos sale la página principal */ }

  const hoy = new Date().toISOString().slice(0, 10)
  const locs = [
    'https://movtek.co/',
    ...empresas.map((e) => `https://${String(e.slug).toLowerCase()}.movtek.co/`),
  ]
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    locs
      .map((u) => `  <url><loc>${u}</loc><lastmod>${hoy}</lastmod><changefreq>weekly</changefreq></url>`)
      .join('\n') +
    '\n</urlset>\n'

  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.status(200).send(xml)
}
