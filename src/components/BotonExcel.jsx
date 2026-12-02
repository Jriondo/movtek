// Botón e ícono unificado para descargar a Excel (verde, con hoja de cálculo y flecha de descarga).
export function IconoExcel({ size = 18, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      {/* Hoja verde estilo Excel */}
      <rect x="3" y="2.5" width="18" height="19" rx="3" fill="#1D6F42" />
      <rect x="6" y="6" width="12" height="12" rx="1" fill="#fff" fillOpacity="0.12" />
      {/* Líneas de la cuadrícula */}
      <path d="M6 10h12M6 14h12M10 6v12M14 6v12" stroke="#fff" strokeOpacity="0.55" strokeWidth="1" />
      {/* "X" de Excel */}
      <path d="M9 9.2l6 5.6M15 9.2l-6 5.6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export default function BotonExcel({ onClick, disabled = false, children = 'Descargar a Excel', className = 'btn-ghost' }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`inline-flex items-center gap-2 ${className}`}>
      <IconoExcel />
      <span>{children}</span>
    </button>
  )
}
