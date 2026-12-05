import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { EmpresaProvider } from './context/EmpresaContext.jsx'
import { BASENAME } from './lib/baseUrl'
import { initTema } from './lib/tema'
import { sincronizarSesionEntrePestanas } from './lib/sesionTabs'

// Tema: en la app/APK siempre oscuro; en PC según la preferencia (Automático/Claro/Oscuro).
// La impresión siempre sale en blanco (la piel oscura solo aplica en pantalla).
initTema()

// Comparte la sesión entre pestañas del mismo navegador (web), para que
// "Abrir en pestaña nueva" funcione. Al cerrar todo, la sesión se pierde.
sincronizarSesionEntrePestanas()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={BASENAME}>
      <AuthProvider>
        <EmpresaProvider>
          <App />
        </EmpresaProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
