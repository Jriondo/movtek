import { useEffect, useState } from 'react'
import { listAvisosVigentes } from '../lib/db'

// Banner de avisos/anuncios: aparece arriba del Inicio (plataforma) y de la app.
// Muestra los avisos vigentes para la empresa y el rol del usuario. Cada persona
// puede cerrarlos en su dispositivo; además se ocultan solos al llegar la fecha.
const LS_CERRADOS = 'movtek_avisos_cerrados'
const leerCerrados = () => { try { return new Set(JSON.parse(localStorage.getItem(LS_CERRADOS) || '[]')) } catch { return new Set() } }
const guardarCerrados = (set) => { try { localStorage.setItem(LS_CERRADOS, JSON.stringify([...set])) } catch {} }

export default function BannerAvisos({ empresaId = null, rol = '', className = '' }) {
  const [avisos, setAvisos] = useState([])
  const [cerrados, setCerrados] = useState(leerCerrados)

  useEffect(() => {
    let vivo = true
    listAvisosVigentes({ empresaId, rol }).then((a) => { if (vivo) setAvisos(a || []) }).catch(() => {})
    return () => { vivo = false }
  }, [empresaId, rol])

  const cerrar = (id) => {
    const s = new Set(cerrados); s.add(id); setCerrados(s); guardarCerrados(s)
  }

  const visibles = avisos.filter((a) => !cerrados.has(a.id))
  if (!visibles.length) return null

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {visibles.map((a) => {
        const urgente = a.nivel === 'urgente'
        const fondo = urgente
          ? 'linear-gradient(90deg,#dc2626,#ef4444)'
          : 'linear-gradient(90deg,#16a34a,#10b981)'
        return (
          <div key={a.id} className="relative overflow-hidden rounded-2xl p-4 pr-10 text-white shadow-md" style={{ background: fondo }}>
            <button onClick={() => cerrar(a.id)} title="Cerrar aviso"
              className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white/20 text-white hover:bg-white/30">✕</button>
            <div className="flex items-start gap-3">
              <span className="text-xl leading-none">{urgente ? '⚠️' : '📣'}</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-extrabold">{a.titulo}</p>
                {a.cuerpo && <p className="mt-1 whitespace-pre-line text-sm text-white/95">{a.cuerpo}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80">
                  {a.enlace && (
                    <a href={a.enlace} target="_blank" rel="noreferrer" className="font-bold text-white underline underline-offset-2">Ver más</a>
                  )}
                  {a.hasta && <span>Vigente hasta {a.hasta}</span>}
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
