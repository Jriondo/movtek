// Preferencia de tema del usuario: 'auto' (según el sistema), 'light' u 'dark'.
// Funciona igual en la web y en la app instalada / APK.
const KEY = 'movtek_theme'

export function getTema() {
  try { return localStorage.getItem(KEY) || 'auto' } catch { return 'auto' }
}

export function aplicarTema() {
  const pref = getTema()
  const sysDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
  // 'light' => siempre claro; 'dark' => siempre oscuro; 'auto' => según el sistema (teléfono o PC).
  const dark = pref === 'dark' ? true : pref === 'light' ? false : !!sysDark
  try { document.documentElement.classList.toggle('movtek-dark', !!dark) } catch {}
}

export function setTema(v) {
  try { localStorage.setItem(KEY, v) } catch {}
  aplicarTema()
}

// Aplica al cargar y reacciona a los cambios del sistema (cuando está en 'auto').
export function initTema() {
  aplicarTema()
  try { window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', aplicarTema) } catch {}
}
