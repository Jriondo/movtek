// Fondo + tarjeta de cristal oscura para TODAS las pantallas de acceso/registro
// (login y registro de propietario, acceso del conductor, etc.). Diseño unificado.
export default function PantallaAcceso({ children, maxW = 'max-w-md' }) {
  return (
    <div className="fusion relative min-h-screen overflow-hidden">
      <style>{`
        /* El fondo oscuro toma el color de la empresa (variables del tema); si no hay, azul por defecto. */
        .fusion-bg { background: radial-gradient(circle at 25% 20%, rgb(var(--brand-800, 22 49 126)), #0a0f1a 62%); }
        .fusion-grid { background-image:
          linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px);
          background-size: 44px 44px; }
        .fusion-card .label { color: rgba(255,255,255,.82); }
        .fusion-card .input { background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.2); color: #fff; }
        .fusion-card .input::placeholder { color: rgba(255,255,255,.45); }
        .fusion-card .input:focus { border-color: rgb(var(--brand-400, 147 180 255)); box-shadow: 0 0 0 3px rgba(255,255,255,.14); }
        .fusion-card .text-ink { color: #fff; }
        .fusion-card .text-ink-soft { color: rgba(255,255,255,.8); }
        .fusion-card .text-ink-faint { color: rgba(255,255,255,.6); }
        .fusion-card .text-brand-600, .fusion-card .text-brand-500 { color: rgb(var(--brand-300, 147 180 255)); }
        /* Mensajes de éxito/error legibles sobre el fondo oscuro. */
        .fusion-card .text-mint-600, .fusion-card .text-mint-500 { color: #6ee7b7; }
        .fusion-card .text-coral-500, .fusion-card .text-coral-400 { color: #fda4af; }
        .fusion-card .btn-ghost { color: rgba(255,255,255,.82); }
      `}</style>
      <div className="fusion-bg absolute inset-0" />
      <div className="fusion-grid absolute inset-0" />
      <div className="pointer-events-none absolute left-[6%] top-[8%] h-[420px] w-[420px] rounded-full bg-brand-500 opacity-45 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-[2%] right-[6%] h-[360px] w-[360px] rounded-full opacity-45 blur-[120px]" style={{ backgroundColor: 'rgb(var(--accent-500, 249 115 22))' }} />

      <div className="relative z-10 grid min-h-screen place-items-center px-6 py-10">
        <div className={`fusion-card w-full ${maxW} rounded-[28px] border border-white/25 bg-white/10 p-7 shadow-[0_30px_80px_rgba(0,0,0,.45)] backdrop-blur-xl sm:p-9`}>
          {children}
        </div>
      </div>
    </div>
  )
}
