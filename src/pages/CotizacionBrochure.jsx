import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getCotizacion } from '../lib/db'
import { periodicidadLabel } from './Cotizaciones'
import movtekLogo from '../assets/movtek-logo.webp'

const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const fechaCorta = (d) => (d ? new Date(d).toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' }) : '')

const FEATURES = [
  ['📄', 'FUEC electrónico', 'Genera, imprime y verifica por QR el Formato Único en segundos.'],
  ['✅', 'Preoperacionales', 'Inspección diaria desde el celular, con evidencias y reportes.'],
  ['🚐', 'Flota y mantenimiento', 'Vehículos, propietarios y ficha de mantenimiento al día.'],
  ['🛣️', 'Plan de rodamiento', 'Programa y controla cuándo rueda cada vehículo.'],
  ['👥', 'Conductores y clientes', 'Base única, sin duplicados.'],
  ['📊', 'Reportes y cobros', 'Historial, reportes y control de cobros.'],
  ['🌐', 'Marca propia', 'Tu dominio, tu logo y tus colores.'],
  ['📱', 'App para conductores', 'Instalable en el celular, sin tiendas.'],
  ['📣', 'Avisos al equipo', 'Comunica capacitaciones y novedades.'],
]

export default function CotizacionBrochure() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [c, setC] = useState(undefined)
  const [descargando, setDescargando] = useState(false)
  const docRef = useRef(null)

  useEffect(() => { getCotizacion(id).then(setC).catch(() => setC(null)) }, [id])

  async function descargarPdf() {
    if (descargando || !docRef.current) return
    setDescargando(true)
    try {
      const [{ jsPDF }, h2c] = await Promise.all([import('jspdf'), import('html2canvas-pro')])
      const html2canvas = h2c.default
      const canvas = await html2canvas(docRef.current, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false })
      const img = canvas.toDataURL('image/jpeg', 0.92)
      const pdf = new jsPDF('p', 'mm', 'a4')
      const pw = pdf.internal.pageSize.getWidth()
      const ph = pdf.internal.pageSize.getHeight()
      const imgH = (canvas.height * pw) / canvas.width
      let heightLeft = imgH, position = 0
      pdf.addImage(img, 'JPEG', 0, position, pw, imgH)
      heightLeft -= ph
      while (heightLeft > 0) { position -= ph; pdf.addPage(); pdf.addImage(img, 'JPEG', 0, position, pw, imgH); heightLeft -= ph }
      const nombre = (c?.dirigido_a || 'cotizacion').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40)
      pdf.save(`Cotizacion-Movtek-${nombre}.pdf`)
    } catch (e) {
      alert('No se pudo generar el PDF. ' + (e?.message || e))
    } finally { setDescargando(false) }
  }

  if (c === undefined) return <div style={{ display: 'grid', minHeight: '100vh', placeItems: 'center', color: '#64748b' }}>Cargando…</div>
  if (c === null) return (
    <div style={{ display: 'grid', minHeight: '100vh', placeItems: 'center', padding: 24, textAlign: 'center', fontFamily: 'system-ui' }}>
      <div>
        <p style={{ fontWeight: 700 }}>No se encontró la cotización</p>
        <p style={{ color: '#64748b', marginTop: 6 }}>Verifica que hayas iniciado sesión como administrador de Movtek.</p>
      </div>
    </div>
  )

  const incluye = (c.incluye || '').split('\n').map((s) => s.trim()).filter(Boolean)
  const total = (Number(c.valor) || 0) + (Number(c.parametrizacion) || 0)
  const folio = String(c.id || '').replace(/-/g, '').slice(0, 6).toUpperCase()

  return (
    <div className="cb-page">
      <style>{`
        .cb-page { background:#eef2f8; min-height:100vh; font-family:'Inter',ui-sans-serif,system-ui,sans-serif; color:#0d1626; }
        .cb-bar { position:sticky; top:0; z-index:5; display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:#0b1322; color:#fff; padding:12px max(16px,env(safe-area-inset-left,0px)); }
        .cb-bar b { font-family:'Space Grotesk',sans-serif; margin-right:auto; }
        .cb-btn { border:0; cursor:pointer; font-weight:700; font-size:.9rem; border-radius:10px; padding:9px 16px; }
        .cb-btn.p { background:#2f6bff; color:#fff; }
        .cb-btn.g { background:rgba(255,255,255,.12); color:#fff; }
        .cb-doc { max-width:900px; margin:22px auto; background:#fff; box-shadow:0 20px 50px -24px rgba(0,0,0,.4); overflow:hidden; }
        .cb-h2,.cb-h3 { font-family:'Space Grotesk',sans-serif; font-weight:700; margin:0; line-height:1.14; }
        .cb-eyebrow { font-size:.72rem; letter-spacing:.16em; text-transform:uppercase; color:#2f6bff; font-weight:700; }

        /* Cabecera */
        .cb-head { background:radial-gradient(800px 320px at 100% -30%,#17294e 0,transparent 55%),#0a1430; color:#fff; padding:26px 36px; display:flex; flex-wrap:wrap; gap:16px; align-items:center; justify-content:space-between; }
        .cb-plate { background:#fff; border-radius:12px; padding:8px 14px; display:inline-flex; }
        .cb-plate img { height:42px; width:auto; display:block; }
        .cb-head .meta { text-align:right; font-size:.82rem; color:#b7c4dd; }
        .cb-head .meta b { color:#fff; font-size:1.05rem; display:block; }

        .cb-body { padding:32px 36px; display:flex; flex-direction:column; gap:30px; }

        /* Dirigida a */
        .cb-dirig { background:#eef3ff; border:1px solid #d7e3ff; border-radius:14px; padding:18px 20px; display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; }
        .cb-k { font-size:.68rem; letter-spacing:.12em; text-transform:uppercase; color:#2f6bff; font-weight:700; }
        .cb-dirig .v { font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.3rem; margin-top:3px; }
        .cb-dirig .s { color:#46536b; font-size:.9rem; margin-top:3px; }

        /* Pitch */
        .cb-pitch h2 { font-size:1.9rem; margin-top:8px; letter-spacing:-.01em; }
        .cb-pitch h2 span { color:#2f6bff; }
        .cb-pitch p { color:#46536b; margin-top:10px; max-width:62ch; }

        /* Antes / Con Movtek */
        .cb-compare { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .cb-col { border-radius:16px; padding:20px; }
        .cb-col.before { background:#f6f8fc; border:1px solid #e1e8f4; }
        .cb-col.after { background:linear-gradient(160deg,#2f6bff,#1e4fd0); color:#fff; }
        .cb-col .lbl { font-size:.68rem; text-transform:uppercase; letter-spacing:.12em; font-weight:700; }
        .cb-col.before .lbl { color:#c27803; }
        .cb-col.after .lbl { color:#bcd2ff; }
        .cb-col h3 { font-size:1.05rem; margin-top:6px; }
        .cb-col ul { list-style:none; margin:14px 0 0; padding:0; display:flex; flex-direction:column; gap:9px; }
        .cb-col li { display:flex; gap:9px; align-items:flex-start; font-size:.92rem; }
        .cb-col.before li { color:#46536b; }
        .cb-mk { flex:none; width:20px; height:20px; border-radius:999px; display:grid; place-items:center; font-weight:800; font-size:.68rem; margin-top:1px; }
        .cb-col.before .cb-mk { background:#fdecc8; color:#b45309; }
        .cb-col.after .cb-mk { background:rgba(255,255,255,.2); color:#fff; }

        /* Funciones */
        .cb-sec h2 { font-size:1.5rem; }
        .cb-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:14px; margin-top:16px; }
        .cb-feat { background:#f6f8fc; border:1px solid #e1e8f4; border-radius:14px; padding:16px; }
        .cb-feat .ic { width:40px; height:40px; display:grid; place-items:center; border-radius:11px; background:#e8f0ff; font-size:1.25rem; }
        .cb-feat h4 { font-family:'Space Grotesk',sans-serif; font-size:.98rem; margin:10px 0 0; }
        .cb-feat p { margin:6px 0 0; color:#46536b; font-size:.84rem; }

        /* Qué incluye */
        .cb-list { list-style:none; margin:14px 0 0; padding:0; display:grid; grid-template-columns:1fr 1fr; gap:10px 22px; }
        .cb-list li { display:flex; gap:10px; align-items:flex-start; font-size:.94rem; color:#1f2a3d; }
        .cb-ck { flex:none; width:22px; height:22px; border-radius:999px; background:#d5f6e8; color:#0f9d6b; display:grid; place-items:center; font-weight:800; font-size:.72rem; margin-top:1px; }

        /* Inversión */
        .cb-cards { display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-top:16px; }
        .cb-card { border-radius:16px; padding:22px; }
        .cb-card.a { background:#f4f7fc; border:1px solid #e1e8f4; }
        .cb-card.b { background:linear-gradient(160deg,#2f6bff,#1e4fd0); color:#fff; }
        .cb-card .lbl { font-size:.7rem; letter-spacing:.1em; text-transform:uppercase; font-weight:700; }
        .cb-card.a .lbl { color:#64748b; }
        .cb-card.b .lbl { color:#bcd2ff; }
        .cb-card .amt { font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.9rem; margin-top:8px; }
        .cb-card .per { font-size:.82rem; opacity:.85; margin-top:2px; }
        .cb-total { margin-top:16px; background:#0a1430; color:#fff; border-radius:14px; padding:16px 22px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; }
        .cb-total .t { color:#b7c4dd; font-size:.9rem; }
        .cb-total .n { font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.5rem; }

        .cb-notas { background:#fff8ec; border:1px solid #fde9c8; border-radius:12px; padding:14px 18px; color:#7a5a16; font-size:.9rem; white-space:pre-line; }
        .cb-foot { background:#0a1430; color:#aeb9d2; padding:22px 36px; display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; font-size:.86rem; }
        .cb-foot b { color:#fff; font-family:'Space Grotesk',sans-serif; }

        @media (max-width:640px){
          .cb-head,.cb-foot{ padding-left:20px; padding-right:20px; } .cb-body{ padding-left:20px; padding-right:20px; }
          .cb-compare,.cb-grid,.cb-list,.cb-cards{ grid-template-columns:1fr; }
        }
        @media print {
          .cb-page { background:#fff; }
          .cb-bar { display:none !important; }
          .cb-doc { box-shadow:none; margin:0; max-width:none; }
          header, aside, .no-print { display:none !important; }
          body, main { background:#fff !important; padding:0 !important; }
          .cb-feat,.cb-col,.cb-card,.cb-sec,.cb-dirig { break-inside:avoid; }
        }
      `}</style>

      <div className="cb-bar no-print">
        <b>Cotización · {c.dirigido_a}</b>
        <button className="cb-btn p" onClick={descargarPdf} disabled={descargando}>{descargando ? '⏳ Generando…' : '📥 Descargar PDF'}</button>
        <button className="cb-btn g" onClick={() => window.print()}>🖨️ Imprimir / Guardar PDF</button>
        <button className="cb-btn g" onClick={() => navigate('/cotizaciones')}>Volver</button>
      </div>

      <div className="cb-doc" ref={docRef}>
        {/* Cabecera */}
        <div className="cb-head">
          <span className="cb-plate"><img src={movtekLogo} alt="Movtek" /></span>
          <div className="meta">
            <div>Propuesta comercial</div>
            <b>N.º {folio}</b>
            <div>{fechaCorta(c.created_at || new Date())}</div>
          </div>
        </div>

        <div className="cb-body">
          {/* Dirigida a */}
          <div className="cb-dirig">
            <div>
              <div className="cb-k">Dirigida a</div>
              <div className="v">{c.dirigido_a}</div>
              {(c.contacto || c.ciudad) && <div className="s">{[c.contacto, c.ciudad].filter(Boolean).join(' · ')}</div>}
            </div>
            {c.vigencia && (
              <div style={{ textAlign: 'right' }}>
                <div className="cb-k">Válida hasta</div>
                <div className="s" style={{ fontWeight: 700, color: '#0d1626' }}>{fechaCorta(c.vigencia)}</div>
              </div>
            )}
          </div>

          {/* Pitch */}
          <div className="cb-pitch">
            <p className="cb-eyebrow">Una plataforma. Toda tu operación.</p>
            <h2 className="cb-h2">El software que pone a rodar tu <span>empresa de transporte</span></h2>
            <p>FUEC electrónico, preoperacionales, flota y reportes en un solo lugar, con la marca y el dominio propios de tu empresa.</p>
          </div>

          {/* Antes / Con Movtek */}
          <div className="cb-compare">
            <div className="cb-col before">
              <span className="lbl">Antes</span>
              <h3 className="cb-h3">Lento y suelto</h3>
              <ul>
                <li><span className="cb-mk">!</span> FUEC a mano, con errores.</li>
                <li><span className="cb-mk">!</span> Preoperacionales en papel que se pierden.</li>
                <li><span className="cb-mk">!</span> Flota y cobros en libretas y chats.</li>
              </ul>
            </div>
            <div className="cb-col after">
              <span className="lbl">Con Movtek</span>
              <h3 className="cb-h3">Rápido y en orden</h3>
              <ul>
                <li><span className="cb-mk">✓</span> FUEC electrónico en segundos, con QR.</li>
                <li><span className="cb-mk">✓</span> Preoperacionales desde el celular.</li>
                <li><span className="cb-mk">✓</span> Flota, reportes y cobros en la nube.</li>
              </ul>
            </div>
          </div>

          {/* Funciones */}
          <div className="cb-sec">
            <p className="cb-eyebrow">La plataforma</p>
            <h2 className="cb-h2">Todo lo que tu operación necesita</h2>
            <div className="cb-grid">
              {FEATURES.map(([ic, t, d]) => (
                <div className="cb-feat" key={t}><div className="ic">{ic}</div><h4>{t}</h4><p>{d}</p></div>
              ))}
            </div>
          </div>

          {/* Qué incluye */}
          {incluye.length > 0 && (
            <div className="cb-sec">
              <p className="cb-eyebrow">Tu plan</p>
              <h2 className="cb-h2">Qué incluye</h2>
              <ul className="cb-list">
                {incluye.map((it, i) => <li key={i}><span className="cb-ck">✓</span>{it}</li>)}
              </ul>
            </div>
          )}

          {/* Inversión */}
          <div className="cb-sec">
            <p className="cb-eyebrow">La propuesta</p>
            <h2 className="cb-h2">Inversión</h2>
            <div className="cb-cards">
              <div className="cb-card a">
                <div className="lbl">Plataforma</div>
                <div className="amt">{money(c.valor)}</div>
                <div className="per">{periodicidadLabel(c.periodicidad)}</div>
              </div>
              <div className="cb-card b">
                <div className="lbl">Parametrización</div>
                <div className="amt">{money(c.parametrizacion)}</div>
                <div className="per">Pago único (una sola vez)</div>
              </div>
            </div>
            <div className="cb-total">
              <span className="t">Inversión para empezar (parametrización + primer período)</span>
              <span className="n">{money(total)}</span>
            </div>
          </div>

          {/* Notas */}
          {(c.notas || '').trim() && <div className="cb-notas">{c.notas}</div>}
        </div>

        {/* Pie */}
        <div className="cb-foot">
          <span><b>Movtek</b> · Software para transporte especial de pasajeros</span>
          <span>movtek.co · contacto@movtek.co</span>
        </div>
      </div>
    </div>
  )
}
