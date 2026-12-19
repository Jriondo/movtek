import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { getFuec } from '../lib/db'
import { subirFuecPdf } from '../lib/storage'
import { useEmpresa } from '../context/EmpresaContext'
import FuecDocumento from '../components/FuecDocumento'

export default function FuecImprimir({ idProp = null, onBack = null }) {
  const { id: idRoute } = useParams()
  const id = idProp ?? idRoute
  const navigate = useNavigate()
  const { empresa } = useEmpresa()
  const [f, setF] = useState(null)
  const [qr, setQr] = useState('')
  const [descargando, setDescargando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const wrapRef = useRef(null)
  const [scale, setScale] = useState(1)

  useEffect(() => { getFuec(id).then(setF) }, [id])

  useEffect(() => {
    const url = `${window.location.origin}/verificar/${id}`
    QRCode.toDataURL(url, { margin: 1, width: 200 }).then(setQr).catch(() => {})
  }, [id])

  // Ajusta el documento (830px) al ancho de la pantalla (para que se vea bien en el teléfono).
  useEffect(() => {
    function fit() {
      const w = wrapRef.current?.clientWidth || 830
      setScale(Math.min(1, w / 834))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [f])

  const nombreArchivo = () => `FUEC-${f?.numero_fuec || f?.no_maestro || 'documento'}.pdf`

  // Genera el PDF (tamaño carta) y devuelve la instancia jsPDF, sin guardarla.
  async function construirPdf() {
    const screen = wrapRef.current?.querySelector('.fuec-screen')
    const fuec = wrapRef.current?.querySelector('.fuec')
    const prevScale = screen?.style.getPropertyValue('--fuec-scale')
    try {
      const [{ jsPDF }, h2c] = await Promise.all([import('jspdf'), import('html2canvas-pro')])
      const html2canvas = h2c.default
      // Captura a tamaño real (830px) y en modo compacto (igual que impreso).
      screen?.style.setProperty('--fuec-scale', '1')
      fuec?.classList.add('pdffill')
      await new Promise((r) => setTimeout(r, 200))
      const pages = Array.from(fuec.querySelectorAll('.fuec-page'))
      const pdf = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' })
      const pw = pdf.internal.pageSize.getWidth()
      const ph = pdf.internal.pageSize.getHeight()
      for (let i = 0; i < pages.length; i++) {
        const canvas = await html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false })
        const img = canvas.toDataURL('image/jpeg', 0.95)
        let w = pw, h = (canvas.height * pw) / canvas.width
        if (h > ph) { h = ph; w = (canvas.width * ph) / canvas.height }
        if (i > 0) pdf.addPage()
        pdf.addImage(img, 'JPEG', (pw - w) / 2, 0, w, h)
      }
      return pdf
    } finally {
      fuec?.classList.remove('compact')
      screen?.style.setProperty('--fuec-scale', prevScale || '1')
    }
  }

  // Descarga DIRECTA del PDF en tamaño carta (sin abrir el diálogo de impresión).
  async function descargarPdf() {
    if (descargando) return
    setDescargando(true)
    try {
      const pdf = await construirPdf()
      pdf.save(nombreArchivo())
    } catch (e) {
      alert('No se pudo generar el PDF. ' + (e?.message || e))
    } finally {
      setDescargando(false)
    }
  }

  // Enviar por WhatsApp. En el celular comparte el PDF directamente (hoja para compartir
  // del teléfono: WhatsApp, correo, etc.). En el computador sube el PDF y abre WhatsApp
  // con un mensaje que lleva el enlace de descarga del FUEC.
  async function enviarWhatsApp() {
    if (enviando) return
    setEnviando(true)
    try {
      const pdf = await construirPdf()
      const nombre = nombreArchivo()
      const blob = pdf.output('blob')
      const archivo = new File([blob], nombre, { type: 'application/pdf' })
      const empresaNombre = empresa?.razon_social || empresa?.nombre || 'nuestra empresa'
      const texto = `Hola, te comparto el FUEC N° ${f?.numero_fuec || f?.no_maestro || ''} de ${empresaNombre}.`

      // 1) Celular: compartir el archivo PDF directamente (incluye WhatsApp).
      if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], title: nombre, text: texto })
          return
        } catch (err) {
          if (err?.name === 'AbortError') return // el usuario cerró la hoja de compartir
          // si falla el compartir nativo, seguimos al plan B (enlace)
        }
      }

      // 2) Computador / sin compartir nativo: subir el PDF y abrir WhatsApp con el enlace.
      const url = await subirFuecPdf(blob, empresa?.id)
      if (url) {
        const mensaje = `${texto}\n\nDescárgalo aquí: ${url}`
        window.open(`https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank')
      } else {
        // Sin Storage: al menos descargamos el PDF y abrimos WhatsApp para adjuntarlo a mano.
        pdf.save(nombre)
        window.open(`https://wa.me/?text=${encodeURIComponent(texto + '\n\n(Adjunta el PDF que se acaba de descargar.)')}`, '_blank')
      }
    } catch (e) {
      alert('No se pudo preparar el envío por WhatsApp. ' + (e?.message || e))
    } finally {
      setEnviando(false)
    }
  }

  if (!f) return <div className="grid min-h-full place-items-center text-ink-faint">Cargando…</div>

  return (
    <div className="fuec-wrap" ref={wrapRef}>
      <style>{`
        @media screen { .fuec-screen { width:830px; zoom: var(--fuec-scale, 1); } }
        @media print {
          header, aside, .no-print { display:none !important; }
          main { padding:0 !important; }
          body { background:#fff !important; }
        }
      `}</style>
      <div className="mb-4 flex flex-wrap gap-2 no-print">
        <button onClick={descargarPdf} disabled={descargando} className="btn-primary">{descargando ? '⏳ Generando PDF…' : '📥 Descargar PDF'}</button>
        <button onClick={enviarWhatsApp} disabled={enviando} className="btn-ghost !bg-[#25D366] !text-white hover:!bg-[#1ebe5b]">{enviando ? '⏳ Preparando…' : '📱 Enviar por WhatsApp'}</button>
        <button onClick={() => window.print()} className="btn-ghost">🖨️ Imprimir</button>
        <button onClick={() => onBack ? onBack() : navigate('/fuec')} className="btn-ghost">Retornar</button>
      </div>
      <div className="fuec-screen" style={{ '--fuec-scale': scale }}>
        <FuecDocumento f={f} empresa={empresa} qr={qr} />
      </div>
    </div>
  )
}
