import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Configuración de Vite. host:true permite ver la app desde la vista previa.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
  },
  build: {
    // Sube un poco el aviso de "chunk grande": las librerías pesadas (Excel, PDF, mapas)
    // ya cargan solo cuando se usan, así que el aviso no aplica al arranque.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Separa las librerías base en bloques propios. El navegador los guarda en caché
        // y NO los vuelve a descargar en cada actualización de la app: solo baja de nuevo
        // el código que cambió. Resultado: la app abre mucho más rápido en el día a día.
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
})
