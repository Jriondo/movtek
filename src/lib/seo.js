// Actualiza el título y los meta de la página actual, para que los buscadores
// (Google) y las vistas previas (WhatsApp, Facebook) muestren el nombre y la
// descripción correctos de cada página.
export function setSEO({ title, description, image, url } = {}) {
  if (typeof document === 'undefined') return
  if (title) document.title = title

  const meta = (selector, attr, key, value) => {
    if (value == null || value === '') return
    let el = document.head.querySelector(selector)
    if (!el) {
      el = document.createElement('meta')
      el.setAttribute(attr, key)
      document.head.appendChild(el)
    }
    el.setAttribute('content', value)
  }

  meta('meta[name="description"]', 'name', 'description', description)
  meta('meta[property="og:title"]', 'property', 'og:title', title)
  meta('meta[property="og:description"]', 'property', 'og:description', description)
  meta('meta[property="og:type"]', 'property', 'og:type', 'website')
  meta('meta[property="og:url"]', 'property', 'og:url', url)
  meta('meta[property="og:image"]', 'property', 'og:image', image)
  meta('meta[name="twitter:card"]', 'name', 'twitter:card', image ? 'summary_large_image' : 'summary')
  meta('meta[name="twitter:title"]', 'name', 'twitter:title', title)
  meta('meta[name="twitter:description"]', 'name', 'twitter:description', description)
  meta('meta[name="twitter:image"]', 'name', 'twitter:image', image)

  if (url) {
    let link = document.head.querySelector('link[rel="canonical"]')
    if (!link) {
      link = document.createElement('link')
      link.setAttribute('rel', 'canonical')
      document.head.appendChild(link)
    }
    link.setAttribute('href', url)
  }
}
