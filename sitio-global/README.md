# Sitio corporativo MOVTEK GLOBAL S.A.S. (prueba: global.movtek.co)

Sitio estático (HTML + imágenes), independiente de la plataforma React de la raíz del repositorio.

- `index.html`: página de MOVTEK GLOBAL (unidades de negocio, contacto, accesos).
- `academy/`: Campus Virtual MOVTEK ACADEMY (demostrativo).
- "Iniciar sesión" y la unidad MOVTEK SOFTWARE enlazan a la plataforma en https://movtek.co.

## Publicar en Vercel (proyecto separado)
1. Vercel → Add New → Project → importar `Jriondo/movtek`.
2. Root Directory: `sitio-global`. Framework Preset: Other. Sin comando de build.
3. Settings → Domains → agregar `global.movtek.co`.

No modifica el proyecto principal de movtek.co.
