import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getCotizacion } from '../lib/db'
import { periodicidadLabel } from './Cotizaciones'
import movtekLogo from '../assets/movtek-logo.webp'

const money = (n) => '$' + (Number(n) || 0).toLocaleString('es-CO')
const fechaCorta = (d) => (d ? new Date(d).toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' }) : '')

const FEATURES = [
  ['📄', 'FUEC electrónico', 'Genera, imprime y verifica por QR en segundos.'],
  ['✅', 'Preoperacionales', 'Inspección diaria desde el celular, con evidencias.'],
  ['🚐', 'Flota y mantenimiento', 'Vehículos, propietarios y ficha técnica al día.'],
  ['🛣️', 'Plan de rodamiento', 'Controla cuándo rueda cada vehículo.'],
  ['👥', 'Conductores y clientes', 'Base única, sin duplicados ni reprocesos.'],
  ['📊', 'Reportes y cobros', 'Historial, reportes y cobros mensuales.'],
  ['🌐', 'Marca propia', 'Tu dominio, tu logo y tus colores.'],
  ['📱', 'App para conductores', 'Instalable en el celular, sin tiendas.'],
  ['📣', 'Avisos al equipo', 'Capacitaciones y novedades al instante.'],
]

const PASOS = [
  ['1', 'Parametrización', 'Configuramos tu empresa: marca, usuarios, flota y datos iniciales.'],
  ['2', 'Capacitación', 'Entrenamos a tu equipo de oficina y a los conductores.'],
  ['3', '¡A rodar!', 'Operas con FUEC, preoperacionales y reportes desde el primer día.'],
]

const STATS = [
  ['FUEC', 'en segundos, con QR'],
  ['100%', 'en la nube'],
  ['Tu marca', 'dominio y logo propios'],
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
      pdf.save(`Propuesta-Movtek-${nombre}.pdf`)
    } catch (e) {
      alert('No se pudo generar el PDF. ' + (e?.message || e))
    } finally { setDescargando(false) }
  }

  if (c === undefined) return <div style={{ display: 'grid', minHeight: '100vh', placeItems: 'center', color: '#64748b' }}>Cargando…</div>
  if (c === null) return (
    <div style={{ display: 'grid', minHeight: '100vh', placeItems: 'center', padding: 24, textAlign: 'center', fontFamily: 'system-ui' }}>
      <div>
        <p style={{ fontWeight: 700 }}>No se encontró la cotización</p>
        <p style={{ color: '#64748b', marginTop: 6 }}>Verifica el enlace o vuelve a generarla desde Movtek.</p>
      </div>
    </div>
  )

  const incluye = (c.incluye || '').split('\n').map((s) => s.trim()).filter(Boolean)
  const total = (Number(c.valor) || 0) + (Number(c.parametrizacion) || 0)
  const folio = String(c.id || '').replace(/-/g, '').slice(0, 6).toUpperCase()

  return (
    <div className="cb-page">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap');

        :root{
          --em:#10b981; --em2:#047857; --dark:#07140f; --dark2:#0b1f17;
          --lime:#a3e635; --mint:#9fe6cf; --ink:#0c1b16; --soft:#46564e;
          --line:#e3ebe6; --panel:#f5f8f6;
        }
        .cb-page{ background:#e9efea; min-height:100vh; font-family:'Inter',ui-sans-serif,system-ui,sans-serif; color:var(--ink); -webkit-font-smoothing:antialiased; }
        .cb-bar{ position:sticky; top:0; z-index:5; display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:var(--dark); color:#fff; padding:12px max(16px,env(safe-area-inset-left,0px)); }
        .cb-bar b{ font-family:'Space Grotesk',sans-serif; margin-right:auto; font-size:.95rem; }
        .cb-btn{ border:0; cursor:pointer; font-weight:700; font-size:.9rem; border-radius:10px; padding:9px 16px; }
        .cb-btn.p{ background:var(--em); color:#05261b; }
        .cb-btn.g{ background:rgba(255,255,255,.12); color:#fff; }

        .cb-doc{ max-width:820px; margin:22px auto; background:#fff; box-shadow:0 24px 60px -28px rgba(0,0,0,.5); overflow:hidden; border-radius:6px; }
        .cb-h2{ font-family:'Space Grotesk',sans-serif; font-weight:700; margin:0; line-height:1.12; font-size:1.5rem; letter-spacing:-.01em; }
        .cb-h3{ font-family:'Space Grotesk',sans-serif; font-weight:700; margin:0; line-height:1.14; }
        .cb-eyebrow{ font-size:.7rem; letter-spacing:.17em; text-transform:uppercase; color:var(--em2); font-weight:800; margin:0 0 2px; }

        /* ===== PORTADA ===== */
        .cb-cover{ position:relative; color:#fff; padding:40px 44px 40px; background:
            radial-gradient(760px 300px at 115% -10%, rgba(16,185,129,.4) 0, transparent 55%),
            radial-gradient(620px 280px at -12% 118%, rgba(163,230,53,.22) 0, transparent 55%),
            linear-gradient(158deg,var(--dark2) 0%, var(--dark) 100%); }
        .cb-cover .top{ display:flex; flex-wrap:wrap; gap:16px; align-items:center; justify-content:space-between; }
        .cb-plate{ background:#fff; border-radius:12px; padding:8px 14px; display:inline-flex; box-shadow:0 8px 24px rgba(0,0,0,.25); }
        .cb-plate img{ height:38px; width:auto; display:block; }
        .cb-cover .meta{ text-align:right; font-size:.78rem; color:var(--mint); line-height:1.5; }
        .cb-cover .meta b{ color:#fff; font-size:1rem; display:block; letter-spacing:.02em; }
        .cb-cover .kicker{ margin-top:30px; font-size:.72rem; letter-spacing:.2em; text-transform:uppercase; color:#8ff0cf; font-weight:800; }
        .cb-cover h1{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:2.35rem; line-height:1.07; margin:10px 0 0; letter-spacing:-.025em; max-width:17ch; }
        .cb-cover h1 span{ color:#a3e635; }
        .cb-cover .sub{ margin-top:14px; max-width:56ch; color:#d4ece2; font-size:1rem; line-height:1.55; }

        .cb-cover .band{ margin-top:26px; display:flex; flex-wrap:wrap; gap:12px; align-items:stretch; }
        .cb-para{ flex:1 1 230px; display:flex; flex-direction:column; gap:3px; background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.16); border-radius:14px; padding:14px 18px; }
        .cb-para .k{ font-size:.64rem; letter-spacing:.14em; text-transform:uppercase; color:#8ff0cf; font-weight:800; }
        .cb-para .v{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.25rem; }
        .cb-para .s{ color:#bfe0d3; font-size:.86rem; }
        .cb-stats{ flex:1 1 230px; display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
        .cb-stat{ background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.14); border-radius:14px; padding:12px 10px; text-align:center; }
        .cb-stat b{ display:block; font-family:'Space Grotesk',sans-serif; font-weight:700; color:#a3e635; font-size:1.05rem; line-height:1.1; }
        .cb-stat span{ display:block; margin-top:3px; color:#cfe8dd; font-size:.68rem; line-height:1.25; }

        .cb-body{ padding:32px 44px; display:flex; flex-direction:column; gap:30px; }

        /* Antes / Con Movtek */
        .cb-compare{ display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .cb-col{ border-radius:16px; padding:20px; }
        .cb-col.before{ background:var(--panel); border:1px solid var(--line); }
        .cb-col.after{ background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; box-shadow:0 14px 30px -16px rgba(4,120,87,.7); }
        .cb-col .lbl{ font-size:.66rem; text-transform:uppercase; letter-spacing:.12em; font-weight:800; }
        .cb-col.before .lbl{ color:#c27803; }
        .cb-col.after .lbl{ color:#c7f9e5; }
        .cb-col h3{ font-size:1.05rem; margin-top:6px; }
        .cb-col ul{ list-style:none; margin:14px 0 0; padding:0; display:flex; flex-direction:column; gap:9px; }
        .cb-col li{ display:flex; gap:9px; align-items:flex-start; font-size:.9rem; line-height:1.35; }
        .cb-col.before li{ color:var(--soft); }
        .cb-mk{ flex:none; width:20px; height:20px; border-radius:999px; display:grid; place-items:center; font-weight:800; font-size:.66rem; margin-top:1px; }
        .cb-col.before .cb-mk{ background:#fdecc8; color:#b45309; }
        .cb-col.after .cb-mk{ background:rgba(255,255,255,.24); color:#fff; }

        /* Funciones */
        .cb-grid{ display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-top:14px; }
        .cb-feat{ background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:15px; }
        .cb-feat .ic{ width:40px; height:40px; display:grid; place-items:center; border-radius:11px; background:#dcfce7; font-size:1.25rem; }
        .cb-feat h4{ font-family:'Space Grotesk',sans-serif; font-size:.95rem; margin:10px 0 0; }
        .cb-feat p{ margin:5px 0 0; color:var(--soft); font-size:.8rem; line-height:1.4; }

        /* Qué incluye */
        .cb-list{ list-style:none; margin:14px 0 0; padding:0; display:grid; grid-template-columns:1fr 1fr; gap:10px 22px; }
        .cb-list li{ display:flex; gap:10px; align-items:flex-start; font-size:.92rem; color:#1a2a22; line-height:1.4; }
        .cb-ck{ flex:none; width:21px; height:21px; border-radius:999px; background:#d1fae5; color:var(--em2); display:grid; place-items:center; font-weight:800; font-size:.7rem; margin-top:1px; }

        /* Cómo empezamos */
        .cb-steps{ display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin-top:14px; }
        .cb-step{ border:1px solid var(--line); border-radius:14px; padding:18px; background:#fff; position:relative; }
        .cb-step .n{ width:32px; height:32px; border-radius:999px; background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; font-family:'Space Grotesk',sans-serif; font-weight:700; display:grid; place-items:center; }
        .cb-step h4{ font-family:'Space Grotesk',sans-serif; margin:12px 0 0; font-size:.98rem; }
        .cb-step p{ margin:5px 0 0; color:var(--soft); font-size:.83rem; line-height:1.4; }

        /* ===== INVERSIÓN ===== */
        .cb-quote{ background:var(--panel); border:1px solid var(--line); border-radius:18px; padding:24px; }
        .cb-cards{ display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-top:4px; }
        .cb-card{ border-radius:16px; padding:20px; }
        .cb-card.a{ background:#fff; border:1px solid var(--line); }
        .cb-card.b{ background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; }
        .cb-card .lbl{ font-size:.68rem; letter-spacing:.1em; text-transform:uppercase; font-weight:800; }
        .cb-card.a .lbl{ color:#64748b; }
        .cb-card.b .lbl{ color:#c7f9e5; }
        .cb-card .amt{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.9rem; margin-top:8px; }
        .cb-card .per{ font-size:.8rem; opacity:.85; margin-top:2px; }
        .cb-total{ margin-top:14px; background:var(--dark); color:#fff; border-radius:14px; padding:18px 22px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; }
        .cb-total .t{ color:var(--mint); font-size:.88rem; max-width:34ch; }
        .cb-total .n{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.65rem; }
        .cb-valid{ margin-top:12px; font-size:.82rem; color:#5a6b62; }
        .cb-valid b{ color:var(--em2); }

        .cb-notas{ background:#fffaf0; border:1px solid #fde9c8; border-radius:12px; padding:14px 18px; color:#7a5a16; font-size:.88rem; white-space:pre-line; line-height:1.45; }

        /* CTA */
        .cb-cta{ background:linear-gradient(158deg,var(--dark2),var(--dark)); color:#fff; border-radius:18px; padding:28px 30px; text-align:center; }
        .cb-cta h2{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.5rem; margin:0; }
        .cb-cta p{ color:#bfe0d3; margin:8px auto 0; max-width:52ch; line-height:1.5; }
        .cb-cta .row{ margin-top:18px; display:flex; flex-wrap:wrap; gap:10px; justify-content:center; }
        .cb-chip{ display:inline-flex; align-items:center; gap:7px; background:rgba(16,185,129,.14); border:1px solid rgba(163,230,53,.38); color:#d1fae5; border-radius:999px; padding:10px 20px; font-weight:800; font-size:.9rem; text-decoration:none; cursor:pointer; transition:transform .12s ease, background .12s ease, box-shadow .12s ease; }
        .cb-chip:hover{ transform:translateY(-2px); background:rgba(16,185,129,.24); box-shadow:0 6px 18px rgba(0,0,0,.25); }
        .cb-chip.hi{ background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; border-color:transparent; box-shadow:0 4px 14px rgba(16,185,129,.4); }

        .cb-foot{ background:var(--dark); color:#9fb3a8; padding:20px 44px; display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; font-size:.84rem; }
        .cb-foot b{ color:#fff; font-family:'Space Grotesk',sans-serif; }

        @media (max-width:640px){
          .cb-cover,.cb-foot{ padding-left:22px; padding-right:22px; } .cb-body{ padding-left:22px; padding-right:22px; }
          .cb-cover h1{ font-size:1.9rem; }
          .cb-compare,.cb-grid,.cb-list,.cb-cards,.cb-steps,.cb-stats{ grid-template-columns:1fr; }
          .cb-stats{ grid-template-columns:repeat(3,1fr); }
        }

        /* ===== IMPRESIÓN (clave: forzar colores y cortes limpios) ===== */
        @media print{
          @page{ size:A4; margin:0; }
          html,body,.cb-page{ background:#fff !important; margin:0 !important; padding:0 !important; }
          *{ -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; }
          header, aside, nav, .no-print, .cb-bar{ display:none !important; }
          main{ background:#fff !important; padding:0 !important; margin:0 !important; }
          .cb-doc{ box-shadow:none !important; margin:0 !important; max-width:none !important; width:100% !important; border-radius:0 !important; }
          .cb-cover{ padding:34px 40px; }
          .cb-body{ padding:30px 40px; gap:26px; }
          /* No partir tarjetas ni secciones a la mitad */
          .cb-sec, .cb-compare, .cb-col, .cb-feat, .cb-card, .cb-step, .cb-quote, .cb-cta, .cb-notas, .cb-grid, .cb-steps, .cb-cards{ break-inside:avoid; }
          /* La inversión empieza en página nueva para verse completa */
          .cb-break{ break-before:page; }
        }
      `}</style>

      <div className="cb-bar no-print">
        <b>Propuesta · {c.dirigido_a}</b>
        <button className="cb-btn p" onClick={descargarPdf} disabled={descargando}>{descargando ? '⏳ Generando…' : '📥 Descargar PDF'}</button>
        <button className="cb-btn g" onClick={() => window.print()}>🖨️ Imprimir</button>
        <button className="cb-btn g" onClick={() => navigate('/cotizaciones')}>Volver</button>
      </div>

      <div className="cb-doc" ref={docRef}>
        {/* ===== PORTADA ===== */}
        <div className="cb-cover">
          <div className="top">
            <span className="cb-plate"><img src={movtekLogo} alt="Movtek" /></span>
            <div className="meta">
              <div>Propuesta comercial</div>
              <b>N.º {folio}</b>
              <div>{fechaCorta(c.created_at || new Date())}</div>
            </div>
          </div>

          <div className="kicker">Una plataforma · Toda tu operación</div>
          <h1>El software que pone a rodar tu <span>empresa de transporte</span></h1>
          <p className="sub">FUEC electrónico, preoperacionales, flota, reportes y cobros en un solo lugar — con la marca y el dominio propios de tu empresa.</p>

          <div className="band">
            <div className="cb-para">
              <span className="k">Preparada para</span>
              <span className="v">{c.dirigido_a}</span>
              {(c.contacto || c.ciudad) && <span className="s">{[c.contacto, c.ciudad].filter(Boolean).join(' · ')}</span>}
            </div>
            <div className="cb-stats">
              {STATS.map(([b, s]) => <div className="cb-stat" key={b}><b>{b}</b><span>{s}</span></div>)}
            </div>
          </div>
        </div>

        <div className="cb-body">
          {/* Antes / Con Movtek */}
          <div className="cb-sec">
            <div className="cb-compare">
              <div className="cb-col before">
                <span className="lbl">Hoy, sin Movtek</span>
                <h3 className="cb-h3">Lento y suelto</h3>
                <ul>
                  <li><span className="cb-mk">!</span> FUEC a mano, con errores y demoras.</li>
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

          {/* Cómo empezamos */}
          <div className="cb-sec">
            <p className="cb-eyebrow">Sin complicaciones</p>
            <h2 className="cb-h2">Cómo empezamos</h2>
            <div className="cb-steps">
              {PASOS.map(([n, t, d]) => (
                <div className="cb-step" key={n}><div className="n">{n}</div><h4>{t}</h4><p>{d}</p></div>
              ))}
            </div>
          </div>

          {/* ===== INVERSIÓN (página nueva al imprimir) ===== */}
          <div className="cb-sec cb-break">
            <p className="cb-eyebrow">La propuesta</p>
            <h2 className="cb-h2">Tu inversión</h2>
            <div className="cb-quote" style={{ marginTop: 14 }}>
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
              {c.vigencia && <div className="cb-valid">Esta propuesta es válida hasta el <b>{fechaCorta(c.vigencia)}</b>.</div>}
            </div>
          </div>

          {/* Notas */}
          {(c.notas || '').trim() && <div className="cb-notas">{c.notas}</div>}

          {/* CTA */}
          <div className="cb-cta">
            <h2>¿List@ para poner a rodar tu empresa?</h2>
            <p>Agenda una demostración sin costo y empieza a operar con todo en orden.</p>
            <div className="row">
              <a className="cb-chip hi" href="https://wa.me/573000000000" target="_blank" rel="noopener noreferrer">📱 WhatsApp</a>
              <a className="cb-chip" href="mailto:contacto@movtek.co">✉️ contacto@movtek.co</a>
              <a className="cb-chip" href="https://movtek.co" target="_blank" rel="noopener noreferrer">🌐 movtek.co</a>
            </div>
          </div>
        </div>

        {/* Pie */}
        <div className="cb-foot">
          <span><b>Movtek</b> · Software para transporte especial de pasajeros</span>
          <span>Propuesta N.º {folio} · {fechaCorta(c.created_at || new Date())}</span>
        </div>
      </div>
    </div>
  )
}
