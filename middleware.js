// Edge Middleware: da la vista previa por empresa en los subdominios.
//
// Por qué hace falta: en Vercel los "rewrites" del vercel.json solo se aplican
// cuando NO existe un archivo en esa ruta. Como "/" corresponde a index.html
// (que sí existe), el rewrite del subdominio raíz nunca se ejecutaba y el
// enlace mostraba la vista genérica. El middleware corre ANTES del sistema de
// archivos, así que sí puede interceptar "/" y "/app".
//
// Solo se reescribe para los ROBOTS de redes sociales (WhatsApp, Facebook, etc.);
// los usuarios reales siguen cargando la app directa, sin pasar por el endpoint.
import { next, rewrite } from '@vercel/edge'

const BOTS = /facebookexternalhit|facebot|twitterbot|whatsapp|linkedinbot|slackbot|telegrambot|discordbot|pinterest|googlebot|bingbot|embedly|redditbot|applebot|skypeuripreview|vkshare|flipboard|tumblr|bitlybot|nuzzel|qwantify|yandex|google-inspectiontool/i

const RESERVADOS = ['www', 'movtek', 'app', 'api', 'mail']

export const config = { matcher: ['/', '/app'] }

export default function middleware(request) {
  const url = new URL(request.url)
  const host = (request.headers.get('host') || '').toLowerCase().split(':')[0]
  const partes = host.split('.')
  const sub = partes[0]
  const esSub = host.endsWith('movtek.co') && partes.length >= 3 && !RESERVADOS.includes(sub)
  const ua = request.headers.get('user-agent') || ''

  if (esSub && BOTS.test(ua)) {
    const esApp = url.pathname === '/app'
    const destino = new URL(`/api/og?slug=${encodeURIComponent(sub)}${esApp ? '&app=1' : ''}`, request.url)
    return rewrite(destino)
  }
  return next()
}
