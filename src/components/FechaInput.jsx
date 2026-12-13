import { useEffect, useState } from 'react'

const pad = (n) => String(n).padStart(2, '0')

// ISO (aaaa-mm-dd) -> visible (dd/mm/aaaa)
export function isoAVisible(iso) {
  if (!iso) return ''
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

// Acepta pegar/escribir en varios formatos y devuelve ISO (aaaa-mm-dd) o '' si no es válido.
export function parseFecha(s) {
  if (!s) return ''
  const t = String(s).trim()
  // aaaa-mm-dd  /  aaaa/mm/dd
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`
  // dd/mm/aaaa  /  dd-mm-aa  /  dd.mm.aaaa
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/)
  if (m) {
    let y = m[3]
    if (y.length === 2) y = '20' + y
    return `${y}-${pad(m[2])}-${pad(m[1])}`
  }
  return ''
}

// Campo de fecha. Funciona en computador y en celular (iPhone/Android):
//  • Al escribir números, se ponen solos los "/" (13/12/2026) y se guarda al completar.
//  • El icono 📅 abre el CALENDARIO NATIVO del teléfono (input date transparente encima).
export default function FechaInput({ value, onChange, className = '' }) {
  const [txt, setTxt] = useState(isoAVisible(value))
  useEffect(() => { setTxt(isoAVisible(value)) }, [value])

  // Escribir a mano: deja solo dígitos, inserta "/" y, al tener 8, guarda la fecha.
  function handleType(e) {
    const d = e.target.value.replace(/\D/g, '').slice(0, 8)
    let out = d
    if (d.length > 4) out = `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
    else if (d.length > 2) out = `${d.slice(0, 2)}/${d.slice(2)}`
    setTxt(out)
    if (d.length === 8) { const iso = parseFecha(out); if (iso) onChange(iso) }
    else if (d.length === 0) onChange('')
  }

  function commit(raw) {
    const iso = parseFecha(raw)
    if (iso) { onChange(iso); setTxt(isoAVisible(iso)) }
    else if (!raw.trim()) { onChange(''); setTxt('') }
    // si quedó a medias/ inválido, deja lo escrito para que el usuario lo corrija
  }

  return (
    <div className={`relative ${className}`}>
      <input
        className="input pr-11"
        value={txt}
        placeholder="dd/mm/aaaa"
        inputMode="numeric"
        autoComplete="off"
        onChange={handleType}
        onBlur={(e) => commit(e.target.value)}
        onPaste={(e) => {
          const data = (e.clipboardData || window.clipboardData)?.getData('text')
          if (data) { e.preventDefault(); commit(data) }
        }}
      />
      {/* Icono visible del calendario (decorativo). */}
      <span className="pointer-events-none absolute inset-y-0 right-0 flex w-11 items-center justify-center text-lg text-ink-faint" aria-hidden="true">📅</span>
      {/* Calendario NATIVO transparente SOBRE el icono: al tocarlo abre el selector del teléfono. */}
      <input
        type="date"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Elegir del calendario"
        className="absolute inset-y-0 right-0 w-11 cursor-pointer opacity-0"
      />
    </div>
  )
}
