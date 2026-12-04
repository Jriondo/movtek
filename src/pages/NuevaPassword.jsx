import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useEmpresa } from '../context/EmpresaContext'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { getEmpresaPorSlug } from '../lib/db'
import { applyTheme } from '../lib/theme'
import { EMP_PARAM } from '../lib/baseUrl'
import Logo from '../components/Logo'
import PasswordInput from '../components/PasswordInput'

export default function NuevaPassword() {
  const { actualizarPassword } = useAuth()
  const { empresa: empresaCtx } = useEmpresa() || {}
  const navigate = useNavigate()
  // Marca autoritativa: la del enlace (?emp=), buscada directo en la base (tolerante a
  // mayúsculas/espacios y sin depender de la "foto" guardada que puede ser de otra empresa).
  const [empresaLink, setEmpresaLink] = useState(null)
  const empresa = empresaLink || empresaCtx
  useEffect(() => {
    if (!EMP_PARAM) return
    getEmpresaPorSlug(EMP_PARAM).then((e) => {
      if (!e) return
      setEmpresaLink(e)
      applyTheme({ primary: e.color_primario, accent: e.color_acento })
    }).catch(() => {})
  }, [])
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)
  const [validando, setValidando] = useState(false)
  const [expirado, setExpirado] = useState(false)

  // Valida el enlace de restablecer EN EL NAVEGADOR (token_hash). Así el token no lo consume
  // un escáner de correo (que no ejecuta JS) antes que el usuario.
  useEffect(() => {
    if (!isSupabaseConfigured) return
    const href = window.location.href || ''
    // Si Supabase ya devolvió un error en el enlace (vencido/usado), lo mostramos directo.
    if (/error_code=otp_expired|error=access_denied/.test(href)) { setExpirado(true); return }
    const m = href.match(/[?&]token_hash=([^&#]+)/)
    const th = m ? decodeURIComponent(m[1]) : ''
    if (!th) return
    setValidando(true)
    supabase.auth.verifyOtp({ token_hash: th, type: 'recovery' })
      .then(({ error }) => { if (error) setExpirado(true) })
      .catch(() => setExpirado(true))
      .finally(() => setValidando(false))
  }, [])

  // Vuelve al login de la empresa para pedir un enlace nuevo.
  function pedirNuevo() {
    const m = (window.location.href || '').match(/[?&]emp=([^&#]+)/)
    const slug = empresa?.slug || (m ? decodeURIComponent(m[1]) : '')
    window.location.assign(slug ? `/e/${slug}` : '/login')
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    if (password.length < 6) { setError('La contraseña debe tener al menos 6 caracteres.'); return }
    if (password !== password2) { setError('Las contraseñas no coinciden.'); return }
    setBusy(true)
    try {
      await actualizarPassword(password)
      setOk(true)
      setTimeout(() => navigate('/inicio'), 1500)
    } catch (err) {
      const msg = (err?.message || '').toLowerCase()
      if (msg.includes('session') || msg.includes('expired') || msg.includes('invalid')) setExpirado(true)
      else setError((err?.message || '').replace('demo: ', '') || 'No se pudo cambiar la contraseña.')
    } finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex flex-col items-center text-center">
          {empresa?.logo_url
            ? <img src={empresa.logo_url} alt={empresa.nombre} className="h-16 w-auto max-w-[200px] object-contain" />
            : <Logo />}
          {empresa?.nombre && <p className="mt-2 font-display text-base font-extrabold text-ink">{empresa.nombre}</p>}
        </div>

        {expirado ? (
          <div className="text-center">
            <div className="text-4xl">⌛</div>
            <h2 className="mt-3 font-display text-2xl font-extrabold text-ink">El enlace expiró</h2>
            <p className="mt-1 text-sm text-ink-soft">Este enlace ya no es válido o ya se usó. Solicita uno nuevo para crear tu contraseña.</p>
            <button onClick={pedirNuevo} className="btn-primary mt-6 w-full">Solicitar un enlace nuevo</button>
          </div>
        ) : (
          <>
            <h2 className="font-display text-2xl font-extrabold text-ink">Nueva contraseña</h2>
            <p className="mt-1 text-sm text-ink-soft">Crea tu nueva contraseña para ingresar.</p>
            {ok ? (
              <p className="mt-6 rounded-xl bg-mint-500/15 px-4 py-3 text-sm font-medium text-mint-600">✅ Contraseña actualizada. Entrando…</p>
            ) : (
              <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
                <div><label className="label">Nueva contraseña</label><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
                <div><label className="label">Repite la contraseña</label><PasswordInput value={password2} onChange={(e) => setPassword2(e.target.value)} required /></div>
                {error && <p className="rounded-lg bg-coral-400/15 px-3 py-2 text-sm font-medium text-coral-500">{error}</p>}
                <button className="btn-primary mt-1 w-full" disabled={busy || validando}>{validando ? 'Validando enlace…' : busy ? 'Guardando…' : 'Guardar contraseña'}</button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}
