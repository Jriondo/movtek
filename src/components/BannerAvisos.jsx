import { useEffect, useState } from 'react'
import { listAvisosVigentes } from '../lib/db'

// Banner de avisos/anuncios: aparece arriba en TODA la plataforma y en la app.
// Muestra los avisos vigentes para la empresa y el rol del usuario.
// NO se pueden cerrar: son recordatorios obligatorios y desaparecen SOLOS
// cuando pasa la fecha de vigencia (o cuando el administrador los quita).
export default function BannerAvisos({ empresaId = null, rol = '', className = '' }) {
  const [avisos, setAvisos] = useState([])

  useEffect(() => {
    let vivo = true
    const cargar = () => listAvisosVigentes({ empresaId, rol }).then((a) => { if (vivo) setAvisos(a || []) }).catch(() => {})
    cargar()
    // Revisa cada minuto: así aparece un aviso nuevo y desaparece a su hora de fin
    // sin tener que recargar la página.
    const t = setInterval(cargar, 60 * 1000)
    return () => { vivo = false; clearInterval(t) }
  }, [empresaId, rol])

  const visibles = avisos
  if (!visibles.length) return null

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {visibles.map((a) => {
        const urgente = a.nivel === 'urgente'
        const fondo = urgente
          ? 'linear-gradient(90deg,#dc2626,#ef4444)'
          : 'linear-gradient(90deg,#16a34a,#10b981)'
        return (
          <div key={a.id} className="relative overflow-hidden rounded-2xl p-4 text-white shadow-md" style={{ background: fondo }}>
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
