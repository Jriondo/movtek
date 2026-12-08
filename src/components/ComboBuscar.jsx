import { useEffect, useRef, useState } from 'react'

// Combo de buscar/elegir: al enfocar, selecciona el texto (no hay que borrar para elegir otro),
// muestra toda la lista y deja escribir para filtrar. Permite también texto libre.
export default function ComboBuscar({ value = '', onChange, options = [], placeholder = 'Escribe o elige…' }) {
  const [abierto, setAbierto] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const ref = useRef(null)
  const nameRef = useRef(`buscar_${Math.random().toString(36).slice(2)}`)

  const filtradas = (buscando && (value || '').trim())
    ? options.filter((o) => String(o).toLowerCase().includes(String(value).trim().toLowerCase()))
    : options

  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) { setAbierto(false); setBuscando(false) } }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const elegir = (o) => { onChange(o); setAbierto(false); setBuscando(false) }

  return (
    <div className="relative" ref={ref}>
      <input
        className="input w-full pr-8 uppercase"
        value={value}
        placeholder={placeholder}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} name={nameRef.current}
        onFocus={(e) => { setAbierto(true); setBuscando(false); e.target.select() }}
        // Un clic SIEMPRE abre la lista y muestra todas las opciones (aunque ya haya
        // un valor elegido y el campo siga enfocado), para poder cambiar de opción
        // sin tener que borrar y escribir de nuevo.
        onClick={(e) => { setAbierto(true); setBuscando(false); e.target.select() }}
        onChange={(e) => { onChange(e.target.value); setBuscando(true); setAbierto(true) }}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint">▾</span>
      {abierto && (
        <div className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-cloud-line bg-white py-1 shadow-card">
          {filtradas.map((o) => (
            <button key={o} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(o)}
              className={`block w-full px-3 py-2 text-left text-sm uppercase hover:bg-cloud ${String(o) === String(value) ? 'bg-brand-50 font-bold text-brand-600' : 'text-ink'}`}>
              {o}
            </button>
          ))}
          {filtradas.length === 0 && <p className="px-3 py-2 text-sm text-ink-faint">Sin resultados. Debes elegir una opción de la lista.</p>}
        </div>
      )}
    </div>
  )
}
