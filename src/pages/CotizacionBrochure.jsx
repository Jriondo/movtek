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

  // ¿La página está abierta dentro de la app instalada (APK/PWA)? Ahí el navegador
  // normalmente NO deja descargar archivos; en ese caso usamos Imprimir → Guardar como PDF.
  function appInstalada() {
    try {
      return typeof window !== 'undefined' && (
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        window.navigator.standalone === true ||
        /MovtekApp/i.test(navigator.userAgent || '')
      )
    } catch { return false }
  }

  // Imprimir (en celular y PC permite "Guardar como PDF"). Es el método más confiable.
  function imprimir() {
    try { window.print() } catch { /* no-op */ }
  }

  async function descargarPdf() {
    if (descargando || !docRef.current) return
    // Dentro de la app instalada el navegador no descarga archivos: abrimos Imprimir.
    if (appInstalada()) { imprimir(); return }
    setDescargando(true)
    const doc = docRef.current
    try {
      const [{ jsPDF }, h2c] = await Promise.all([import('jspdf'), import('html2canvas-pro')])
      const html2canvas = h2c.default
      // Activamos la variante "hoja completa" para que cada hoja llene su página.
      doc.classList.add('cb-pdf')
      await new Promise((r) => setTimeout(r, 80))
      const pdf = new jsPDF('p', 'mm', 'letter') // tamaño CARTA
      const pw = pdf.internal.pageSize.getWidth()
      const ph = pdf.internal.pageSize.getHeight()
      // scale 1.6: nítido para carta y usa bastante menos memoria (importante en celulares).
      const cap = (el, bg) => html2canvas(el, { scale: 1.6, backgroundColor: bg, useCORS: true, logging: false, imageTimeout: 15000 })
      // Pie de página (se dibuja igual al borde inferior de cada hoja).
      const footEl = doc.querySelector('.cb-foot')
      const footCv = await cap(footEl, '#0a1033')
      const footH = (footCv.height * pw) / footCv.width
      const usable = ph - footH
      const footImg = footCv.toDataURL('image/jpeg', 0.92)
      const sheets = doc.querySelectorAll('.cb-sheet')
      for (let i = 0; i < sheets.length; i++) {
        const cv = await cap(sheets[i], '#ffffff')
        let w = pw, h = (cv.height * pw) / cv.width
        if (h > usable) { h = usable; w = (cv.width * usable) / cv.height } // que nunca se corte
        if (i > 0) pdf.addPage()
        pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', (pw - w) / 2, 0, w, h)
        pdf.addImage(footImg, 'JPEG', 0, ph - footH, pw, footH)
      }
      const nombre = (c?.dirigido_a || 'cotizacion').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40)
      doc.classList.remove('cb-pdf')
      pdf.save(`Propuesta-Movtek-${nombre}.pdf`)
    } catch (e) {
      // Si la descalga directa falla (celular, poca memoria, etc.), caemos a Imprimir.
      doc.classList.remove('cb-pdf')
      alert('Abriremos la vista de impresión: elige "Guardar como PDF" para bajar la propuesta.')
      imprimir()
    } finally { doc.classList.remove('cb-pdf'); setDescargando(false) }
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
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap');

        :root{
          --em:#2563eb; --em2:#1d4ed8; --em3:#1e3a8a; --dark:#0a1033; --dark2:#111a44;
          --lime:#38bdf8; --mint:#bcd4ff; --ink:#0c1426; --soft:#5a6478;
          --line:#e4e9f5; --panel:#f4f7fe; --panel2:#eef3fd;
        }
        .cb-page{ background:#e9eef7; min-height:100vh; font-family:'Inter',ui-sans-serif,system-ui,sans-serif; color:var(--ink); -webkit-font-smoothing:antialiased; }
        .cb-bar{ position:sticky; top:0; z-index:5; display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:var(--dark); color:#fff; padding:12px max(16px,env(safe-area-inset-left,0px)); }
        .cb-bar b{ font-family:'Space Grotesk',sans-serif; margin-right:auto; font-size:.95rem; }
        .cb-btn{ border:0; cursor:pointer; font-weight:700; font-size:.9rem; border-radius:10px; padding:9px 16px; }
        .cb-btn.p{ background:var(--em); color:#fff; }
        .cb-btn.g{ background:rgba(255,255,255,.12); color:#fff; }

        .cb-doc{ max-width:820px; margin:22px auto; background:#fff; box-shadow:0 24px 60px -28px rgba(0,0,0,.5); overflow:hidden; border-radius:10px; }
        .cb-h2{ font-family:'Space Grotesk',sans-serif; font-weight:700; margin:0; line-height:1.12; font-size:1.55rem; letter-spacing:-.015em; }
        .cb-h3{ font-family:'Space Grotesk',sans-serif; font-weight:700; margin:0; line-height:1.14; }
        .cb-eyebrow{ font-size:.68rem; letter-spacing:.18em; text-transform:uppercase; color:var(--em2); font-weight:800; margin:0 0 3px; }

        /* Encabezado de sección: barra de acento + eyebrow + título */
        .cb-head{ display:flex; align-items:center; gap:12px; margin-bottom:16px; }
        .cb-head .acc{ width:5px; align-self:stretch; min-height:38px; border-radius:999px; background:linear-gradient(180deg,var(--em),var(--em2)); flex:none; }

        /* Figuras decorativas */
        .cb-shapes{ position:absolute; inset:0; pointer-events:none; z-index:0; overflow:hidden; }
        .cb-shapes i{ position:absolute; display:block; }
        .cov-s1{ width:180px;height:180px;border-radius:50%;border:2px solid rgba(255,255,255,.12);top:-55px;right:-45px; }
        .cov-s2{ width:92px;height:92px;border-radius:50%;background:rgba(56,189,248,.16);top:58px;right:130px; }
        .cov-s3{ width:48px;height:48px;border:2px solid rgba(56,189,248,.38);top:150px;right:46px;transform:rotate(16deg); }
        .cov-s4{ width:0;height:0;border-left:27px solid transparent;border-right:27px solid transparent;border-bottom:46px solid rgba(255,255,255,.08);bottom:34px;right:230px;transform:rotate(-12deg); }
        .cov-s5{ width:14px;height:14px;border-radius:50%;background:rgba(255,255,255,.28);bottom:88px;right:96px; }
        .cov-s6{ width:26px;height:26px;border:2px solid rgba(255,255,255,.16);bottom:40px;right:150px;transform:rotate(24deg); }
        .cta-s1{ width:150px;height:150px;border-radius:50%;border:2px solid rgba(255,255,255,.12);top:-45px;left:-35px; }
        .cta-s2{ width:74px;height:74px;border-radius:50%;background:rgba(56,189,248,.18);bottom:-22px;right:44px; }
        .cta-s3{ width:40px;height:40px;border:2px solid rgba(56,189,248,.4);top:28px;right:128px;transform:rotate(20deg); }
        .cta-s4{ width:0;height:0;border-left:21px solid transparent;border-right:21px solid transparent;border-bottom:36px solid rgba(255,255,255,.09);bottom:26px;left:86px;transform:rotate(14deg); }
        .cta-s5{ width:12px;height:12px;border-radius:50%;background:rgba(255,255,255,.26);top:40px;left:120px; }
        .ft-s1{ width:110px;height:110px;border-radius:50%;border:2px solid rgba(255,255,255,.10);top:-45px;right:-30px; }
        .ft-s2{ width:34px;height:34px;border-radius:50%;background:rgba(56,189,248,.18);bottom:-14px;right:170px; }
        .ft-s3{ width:22px;height:22px;border:2px solid rgba(56,189,248,.32);top:14px;right:80px;transform:rotate(22deg); }
        .ft-s4{ width:0;height:0;border-left:14px solid transparent;border-right:14px solid transparent;border-bottom:24px solid rgba(255,255,255,.08);bottom:8px;left:300px;transform:rotate(12deg); }
        .ft-s5{ width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,.22);top:26px;left:210px; }

        /* ===== PORTADA ===== */
        .cb-cover{ position:relative; overflow:hidden; color:#fff; padding:42px 46px 38px; background:
            radial-gradient(820px 320px at 112% -12%, rgba(37,99,235,.42) 0, transparent 56%),
            radial-gradient(640px 300px at -14% 120%, rgba(56,189,248,.20) 0, transparent 55%),
            linear-gradient(150deg,#2b63f0 0%, #1b3a8f 46%, #0b1540 100%); }
        .cb-cover::after{ content:""; position:absolute; left:0; right:0; bottom:0; height:4px; background:linear-gradient(90deg,var(--em),var(--lime)); z-index:1; }
        .cb-cover>.top,.cb-cover>.kicker,.cb-cover>h1,.cb-cover>.sub,.cb-cover>.band{ position:relative; z-index:1; }
        .cb-cover .top{ display:flex; flex-wrap:wrap; gap:16px; align-items:center; justify-content:space-between; }
        .cb-plate{ background:#fff; border-radius:14px; padding:10px 16px; display:inline-flex; box-shadow:0 10px 28px rgba(0,0,0,.28); }
        .cb-plate img{ height:40px; width:auto; display:block; }
        .cb-cover .meta{ text-align:right; font-size:.78rem; color:var(--mint); line-height:1.5; }
        .cb-cover .meta b{ color:#fff; font-size:1.02rem; display:block; letter-spacing:.02em; }
        .cb-cover .kicker{ margin-top:32px; font-size:.7rem; letter-spacing:.22em; text-transform:uppercase; color:#9fd0ff; font-weight:800; }
        .cb-cover h1{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:2.5rem; line-height:1.06; margin:12px 0 0; letter-spacing:-.028em; max-width:17ch; }
        .cb-cover h1 span{ color:var(--lime); }
        .cb-cover .sub{ margin-top:15px; max-width:56ch; color:#d4e4ff; font-size:1.02rem; line-height:1.55; }
        .cb-cover .band{ margin-top:28px; display:flex; flex-wrap:wrap; gap:12px; align-items:stretch; }
        .cb-para{ flex:1 1 230px; display:flex; flex-direction:column; justify-content:center; gap:4px; background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.18); border-radius:16px; padding:16px 20px; }
        .cb-para .k{ font-size:.64rem; letter-spacing:.16em; text-transform:uppercase; color:#9fd0ff; font-weight:800; }
        .cb-para .v{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.3rem; }
        .cb-para .s{ color:#c3d8f7; font-size:.88rem; }
        .cb-stats{ flex:1 1 230px; display:grid; grid-template-columns:repeat(3,1fr); gap:10px; }
        .cb-stat{ background:rgba(255,255,255,.07); border:1px solid rgba(255,255,255,.15); border-radius:16px; padding:14px 10px; text-align:center; display:flex; flex-direction:column; justify-content:center; }
        .cb-stat b{ display:block; font-family:'Space Grotesk',sans-serif; font-weight:700; color:var(--lime); font-size:1.08rem; line-height:1.1; }
        .cb-stat span{ display:block; margin-top:4px; color:#cfe0f8; font-size:.68rem; line-height:1.25; }

        .cb-body{ padding:34px 46px; display:flex; flex-direction:column; gap:30px; }

        /* Antes / Con Movtek */
        .cb-compare{ display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .cb-col{ border-radius:18px; padding:22px; }
        .cb-col.before{ background:var(--panel); border:1px solid var(--line); }
        .cb-col.after{ background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; box-shadow:0 16px 34px -18px rgba(29,78,216,.75); }
        .cb-col .lbl{ font-size:.64rem; text-transform:uppercase; letter-spacing:.13em; font-weight:800; }
        .cb-col.before .lbl{ color:#c27803; }
        .cb-col.after .lbl{ color:#cfe3ff; }
        .cb-col h3{ font-size:1.08rem; margin-top:6px; }
        .cb-col ul{ list-style:none; margin:15px 0 0; padding:0; display:flex; flex-direction:column; gap:10px; }
        .cb-col li{ display:flex; gap:10px; align-items:flex-start; font-size:.9rem; line-height:1.38; }
        .cb-col.before li{ color:var(--soft); }
        .cb-mk{ flex:none; width:21px; height:21px; border-radius:999px; display:grid; place-items:center; font-weight:800; font-size:.66rem; margin-top:1px; }
        .cb-col.before .cb-mk{ background:#fdecc8; color:#b45309; }
        .cb-col.after .cb-mk{ background:rgba(255,255,255,.26); color:#fff; }

        /* Funciones */
        .cb-grid{ display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
        .cb-feat{ background:#fff; border:1px solid var(--line); border-radius:16px; padding:16px; }
        .cb-feat .ic{ width:44px; height:44px; display:grid; place-items:center; border-radius:13px; background:linear-gradient(158deg,#dbeafe,#bfdbfe); font-size:1.3rem; box-shadow:inset 0 0 0 1px rgba(37,99,235,.18); }
        .cb-feat h4{ font-family:'Space Grotesk',sans-serif; font-size:.96rem; margin:12px 0 0; }
        .cb-feat p{ margin:5px 0 0; color:var(--soft); font-size:.8rem; line-height:1.42; }

        /* Qué incluye */
        .cb-list{ list-style:none; margin:0; padding:0; columns:2; column-gap:26px; }
        .cb-list li{ break-inside:avoid; display:flex; gap:11px; align-items:flex-start; font-size:.92rem; color:#17213a; line-height:1.4; margin-bottom:11px; }
        .cb-ck{ flex:none; width:22px; height:22px; border-radius:999px; background:#dbeafe; color:var(--em2); display:grid; place-items:center; font-weight:800; font-size:.7rem; margin-top:1px; }

        /* Cómo empezamos */
        .cb-steps{ display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }
        .cb-step{ border:1px solid var(--line); border-radius:16px; padding:20px; background:#fff; position:relative; }
        .cb-step .n{ width:34px; height:34px; border-radius:999px; background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; font-family:'Space Grotesk',sans-serif; font-weight:700; display:grid; place-items:center; box-shadow:0 6px 16px -6px rgba(29,78,216,.7); }
        .cb-step h4{ font-family:'Space Grotesk',sans-serif; margin:13px 0 0; font-size:1rem; }
        .cb-step p{ margin:5px 0 0; color:var(--soft); font-size:.83rem; line-height:1.42; }

        /* ===== INVERSIÓN ===== */
        .cb-quote{ background:linear-gradient(158deg,var(--panel),var(--panel2)); border:1px solid var(--line); border-radius:20px; padding:26px; }
        .cb-cards{ display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .cb-card{ border-radius:18px; padding:22px; }
        .cb-card.a{ background:#fff; border:1px solid var(--line); }
        .cb-card.b{ background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; box-shadow:0 16px 34px -18px rgba(29,78,216,.75); }
        .cb-card .lbl{ font-size:.66rem; letter-spacing:.11em; text-transform:uppercase; font-weight:800; }
        .cb-card.a .lbl{ color:#64748b; }
        .cb-card.b .lbl{ color:#cfe3ff; }
        .cb-card .amt{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:2rem; margin-top:8px; }
        .cb-card .per{ font-size:.8rem; opacity:.85; margin-top:3px; }
        .cb-total{ margin-top:14px; background:var(--dark); color:#fff; border-radius:16px; padding:20px 24px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; position:relative; overflow:hidden; }
        .cb-total::before{ content:""; position:absolute; left:0; top:0; bottom:0; width:5px; background:linear-gradient(180deg,var(--lime),var(--em)); }
        .cb-total .t{ color:var(--mint); font-size:.88rem; max-width:34ch; }
        .cb-total .n{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.8rem; color:var(--lime); }
        .cb-valid{ margin-top:13px; font-size:.82rem; color:#55637d; }
        .cb-valid b{ color:var(--em2); }

        .cb-notas{ background:#fffaf0; border:1px solid #fde9c8; border-left:4px solid #f5b64a; border-radius:12px; padding:14px 18px; color:#7a5a16; font-size:.88rem; white-space:pre-line; line-height:1.45; }

        /* CTA */
        .cb-cta{ position:relative; overflow:hidden; background:
            radial-gradient(500px 220px at 50% -40%, rgba(56,189,248,.18), transparent 60%),
            linear-gradient(120deg,#1d4ed8 0%, #173386 55%, #0b1540 100%); color:#fff; border-radius:20px; padding:30px; text-align:center; }
        .cb-cta>h2,.cb-cta>p,.cb-cta>.row{ position:relative; z-index:1; }
        .cb-cta h2{ font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:1.55rem; margin:0; }
        .cb-cta p{ color:#cfe0f8; margin:9px auto 0; max-width:52ch; line-height:1.5; }
        .cb-cta .row{ margin-top:20px; display:flex; flex-wrap:wrap; gap:10px; justify-content:center; }
        .cb-chip{ display:inline-flex; align-items:center; gap:8px; background:rgba(37,99,235,.16); border:1px solid rgba(56,189,248,.45); color:#d4e4ff; border-radius:999px; padding:11px 22px; font-weight:800; font-size:.9rem; text-decoration:none; cursor:pointer; transition:transform .12s ease, background .12s ease, box-shadow .12s ease; }
        .cb-chip:hover{ transform:translateY(-2px); background:rgba(37,99,235,.28); box-shadow:0 6px 18px rgba(0,0,0,.25); }
        .cb-chip.hi{ background:linear-gradient(158deg,var(--em),var(--em2)); color:#fff; border-color:transparent; box-shadow:0 6px 18px rgba(37,99,235,.45); }

        .cb-foot{ position:relative; overflow:hidden; background:var(--dark); color:#9fb0cf; padding:22px 46px; display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; font-size:.84rem; }
        .cb-foot>span{ position:relative; z-index:1; }
        .cb-foot b{ color:#fff; font-family:'Space Grotesk',sans-serif; }

        @media (max-width:640px){
          .cb-cover,.cb-foot{ padding-left:22px; padding-right:22px; } .cb-body{ padding-left:22px; padding-right:22px; }
          .cb-cover h1{ font-size:1.9rem; }
          .cb-compare,.cb-grid,.cb-cards,.cb-steps{ grid-template-columns:1fr; }
          .cb-list{ columns:1; }
          .cb-stats{ grid-template-columns:repeat(3,1fr); }
        }

        /* ===== IMPRESIÓN: tamaño CARTA, 3 hojas que llenan la página, pie al borde inferior ===== */
        @media print{
          @page{ size:letter; margin:0 0 0.64in 0; } /* margen inferior = franja del pie */
          html,body,.cb-page{ background:#fff !important; margin:0 !important; padding:0 !important; }
          *{ -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; }
          header, aside, nav, .no-print, .cb-bar{ display:none !important; }
          main{ background:#fff !important; padding:0 !important; margin:0 !important; }
          .cb-doc{ box-shadow:none !important; margin:0 !important; max-width:none !important; width:100% !important; border-radius:0 !important; }
          /* No partir piezas por la mitad */
          .cb-feat, .cb-card, .cb-step, .cb-col, .cb-notas, .cb-quote, .cb-cta, .cb-compare{ break-inside:avoid; }
          /* Cada hoja ocupa una página completa y reparte el contenido para llenarla */
          .cb-sheet{ min-height:10.3in; box-sizing:border-box; display:flex; flex-direction:column; }
          .cb-sheet + .cb-sheet{ break-before:page; }
          .cb-cover{ padding:34px 40px; }
          .cb-body{ padding:26px 40px; gap:22px; flex:1 1 auto; }
          .cb-sheet.s1 .cb-body{ justify-content:center; }
          .cb-sheet.s2 .cb-body{ justify-content:center; gap:30px; }
          .cb-sheet.s3 .cb-body{ justify-content:flex-start; gap:14px; }
          /* Hoja 3 compacta: inversión + CTA caben en UNA sola hoja */
          .cb-sheet.s3 .cb-head{ margin-bottom:10px; }
          .cb-sheet.s3 .cb-step{ padding:14px; }
          .cb-sheet.s3 .cb-step h4{ font-size:.92rem; margin-top:8px; }
          .cb-sheet.s3 .cb-step p{ font-size:.78rem; }
          .cb-sheet.s3 .cb-quote{ padding:18px; }
          .cb-sheet.s3 .cb-card{ padding:16px; }
          .cb-sheet.s3 .cb-card .amt{ font-size:1.55rem; }
          .cb-sheet.s3 .cb-total{ padding:14px 18px; margin-top:12px; }
          .cb-sheet.s3 .cb-total .n{ font-size:1.4rem; }
          .cb-sheet.s3 .cb-valid{ margin-top:10px; }
          .cb-sheet.s3 .cb-notas{ padding:11px 16px; font-size:.84rem; }
          .cb-sheet.s3 .cb-cta{ padding:20px; }
          .cb-sheet.s3 .cb-cta h2{ font-size:1.25rem; }
          .cb-sheet.s3 .cb-cta p{ font-size:.85rem; margin-top:6px; }
          .cb-sheet.s3 .cb-cta .row{ margin-top:12px; }
          .cb-sheet.s3 .cb-cta{ margin-top:auto; } /* baja el CTA al fondo de la hoja */
          /* La franja Movtek queda pegada al borde inferior de cada hoja */
          .cb-foot{ position:fixed; left:0; right:0; bottom:0; }
        }
        /* Variante usada SOLO al generar el PDF descargable (captura hoja por hoja) */
        .cb-pdf .cb-sheet{ aspect-ratio:8.5 / 10.36; box-sizing:border-box; display:flex; flex-direction:column; }
        .cb-pdf .cb-body{ flex:1 1 auto; }
        .cb-pdf .cb-sheet.s1 .cb-body{ justify-content:center; }
        .cb-pdf .cb-sheet.s2 .cb-body{ justify-content:center; gap:30px; }
        .cb-pdf .cb-sheet.s3 .cb-body{ justify-content:flex-start; gap:14px; }
        .cb-pdf .cb-sheet.s3 .cb-head{ margin-bottom:10px; }
        .cb-pdf .cb-sheet.s3 .cb-step{ padding:14px; }
        .cb-pdf .cb-sheet.s3 .cb-step h4{ font-size:.92rem; margin-top:8px; }
        .cb-pdf .cb-sheet.s3 .cb-step p{ font-size:.78rem; }
        .cb-pdf .cb-sheet.s3 .cb-quote{ padding:18px; }
        .cb-pdf .cb-sheet.s3 .cb-card{ padding:16px; }
        .cb-pdf .cb-sheet.s3 .cb-card .amt{ font-size:1.55rem; }
        .cb-pdf .cb-sheet.s3 .cb-total{ padding:14px 18px; margin-top:12px; }
        .cb-pdf .cb-sheet.s3 .cb-total .n{ font-size:1.4rem; }
        .cb-pdf .cb-sheet.s3 .cb-valid{ margin-top:10px; }
        .cb-pdf .cb-sheet.s3 .cb-notas{ padding:11px 16px; font-size:.84rem; }
        .cb-pdf .cb-sheet.s3 .cb-cta{ padding:20px; }
        .cb-pdf .cb-sheet.s3 .cb-cta h2{ font-size:1.25rem; }
        .cb-pdf .cb-sheet.s3 .cb-cta p{ font-size:.85rem; margin-top:6px; }
        .cb-pdf .cb-sheet.s3 .cb-cta .row{ margin-top:12px; }
        .cb-pdf .cb-sheet.s3 .cb-cta{ margin-top:auto; }
      `}</style>

      <div className="cb-bar no-print">
        <b>Propuesta · {c.dirigido_a}</b>
        <button className="cb-btn p" onClick={descargarPdf} disabled={descargando}>{descargando ? '⏳ Generando…' : '📥 Descargar PDF'}</button>
        <button className="cb-btn g" onClick={() => window.print()}>🖨️ Imprimir</button>
        <button className="cb-btn g" onClick={() => navigate('/cotizaciones')}>Volver</button>
      </div>

      <div className="cb-doc" ref={docRef}>
        {/* ===== HOJA 1 ===== */}
        <div className="cb-sheet s1">
        {/* ===== PORTADA ===== */}
        <div className="cb-cover">
          <span className="cb-shapes" aria-hidden="true">
            <i className="cov-s1" /><i className="cov-s2" /><i className="cov-s3" /><i className="cov-s4" /><i className="cov-s5" /><i className="cov-s6" />
          </span>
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
          {/* El cambio con Movtek */}
          <div className="cb-sec">
            <div className="cb-head"><span className="acc" /><div><p className="cb-eyebrow">Antes y después</p><h2 className="cb-h2">El cambio con Movtek</h2></div></div>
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
        </div>
        </div>

        {/* ===== HOJA 2 ===== */}
        <div className="cb-sheet s2">
        <div className="cb-body">
          {/* Funciones */}
          <div className="cb-sec cb-funcs">
            <div className="cb-head"><span className="acc" /><div><p className="cb-eyebrow">La plataforma</p><h2 className="cb-h2">Todo lo que tu operación necesita</h2></div></div>
            <div className="cb-grid">
              {FEATURES.map(([ic, t, d]) => (
                <div className="cb-feat" key={t}><div className="ic">{ic}</div><h4>{t}</h4><p>{d}</p></div>
              ))}
            </div>
          </div>

          {/* Qué incluye */}
          {incluye.length > 0 && (
            <div className="cb-sec">
              <div className="cb-head"><span className="acc" /><div><p className="cb-eyebrow">Tu plan</p><h2 className="cb-h2">Qué incluye</h2></div></div>
              <ul className="cb-list">
                {incluye.map((it, i) => <li key={i}><span className="cb-ck">✓</span>{it}</li>)}
              </ul>
            </div>
          )}
        </div>
        </div>

        {/* ===== HOJA 3 ===== */}
        <div className="cb-sheet s3">
        <div className="cb-body">
          {/* Cómo empezamos */}
          <div className="cb-sec cb-pasos">
            <div className="cb-head"><span className="acc" /><div><p className="cb-eyebrow">Sin complicaciones</p><h2 className="cb-h2">Cómo empezamos</h2></div></div>
            <div className="cb-steps">
              {PASOS.map(([n, t, d]) => (
                <div className="cb-step" key={n}><div className="n">{n}</div><h4>{t}</h4><p>{d}</p></div>
              ))}
            </div>
          </div>

          {/* ===== INVERSIÓN ===== */}
          <div className="cb-sec">
            <div className="cb-head"><span className="acc" /><div><p className="cb-eyebrow">La propuesta</p><h2 className="cb-h2">Tu inversión</h2></div></div>
            <div className="cb-quote">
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
            <span className="cb-shapes" aria-hidden="true">
              <i className="cta-s1" /><i className="cta-s2" /><i className="cta-s3" /><i className="cta-s4" /><i className="cta-s5" />
            </span>
            <h2>¿List@ para poner a rodar tu empresa?</h2>
            <p>Agenda una demostración sin costo y empieza a operar con todo en orden.</p>
            <div className="row">
              <a className="cb-chip hi" href="https://wa.me/573000000000" target="_blank" rel="noopener noreferrer">📱 WhatsApp</a>
              <a className="cb-chip" href="mailto:contacto@movtek.co">✉️ contacto@movtek.co</a>
              <a className="cb-chip" href="https://movtek.co" target="_blank" rel="noopener noreferrer">🌐 movtek.co</a>
            </div>
          </div>
        </div>
        </div>

        {/* Pie */}
        <div className="cb-foot">
          <span className="cb-shapes" aria-hidden="true">
            <i className="ft-s1" /><i className="ft-s2" /><i className="ft-s3" /><i className="ft-s4" /><i className="ft-s5" />
          </span>
          <span><b>Movtek</b> · Software para transporte especial de pasajeros</span>
          <span>Propuesta N.º {folio} · {fechaCorta(c.created_at || new Date())}</span>
        </div>
      </div>
    </div>
  )
}
