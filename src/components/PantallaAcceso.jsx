// Fondo + tarjeta de cristal oscura para TODAS las pantallas de acceso/registro
// (login y registro de propietario, acceso del conductor, etc.). Diseño unificado.
export default function PantallaAcceso({ children, maxW = 'max-w-md' }) {
  return (
    <div className="fusion relative min-h-screen overflow-hidden">
      <style>{`
        .fusion-bg { background: radial-gradient(circle at 25% 20%, #16317e, #0a1024 60%); }
        .fusion-grid { background-image:
          linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px);
          background-size: 44px 44px; }
        .fusion-card .label { color: #c7d2fe; }
        .fusion-card .input { background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.2); color: #fff; }
        .fusion-card .input::placeholder { color: rgba(255,255,255,.45); }
        .fusion-card .input:focus { border-color: rgba(147,180,255,.8); box-shadow: 0 0 0 3px rgba(59,130,246,.3); }
        .fusion-card .text-ink { color: #fff; }
        .fusion-card .text-ink-soft { color: #c7d2fe; }
        .fusion-card .text-ink-faint { color: #9fb0d8; }
        .fusion-card .text-brand-600, .fusion-card .text-brand-500 { color: #93b4ff; }
        .fusion-card .btn-primary { box-shadow: 0 10px 30px rgba(29,78,216,.5); }
        .fusion-card .btn-ghost { color: #c7d2fe; }
      `}</style>
      <div className="fusion-bg absolute inset-0" />
      <div className="fusion-grid absolute inset-0" />
      <div className="pointer-events-none absolute left-[6%] top-[8%] h-[420px] w-[420px] rounded-full bg-brand-600 opacity-50 blur-[110px]" />
      <div className="pointer-events-none absolute bottom-[2%] right-[6%] h-[360px] w-[360px] rounded-full opacity-50 blur-[110px]" style={{ backgroundColor: '#f97316' }} />

      <div className="relative z-10 grid min-h-screen place-items-center px-6 py-10">
        <div className={`fusion-card w-full ${maxW} rounded-[28px] border border-white/25 bg-white/10 p-7 shadow-[0_30px_80px_rgba(0,0,0,.45)] backdrop-blur-xl sm:p-9`}>
          {children}
        </div>
      </div>
    </div>
  )
}
