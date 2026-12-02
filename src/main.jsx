import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { EmpresaProvider } from './context/EmpresaContext.jsx'
import { BASENAME } from './lib/baseUrl'
import { initTema } from './lib/tema'

// Tema: en la app/APK siempre oscuro; en PC según la preferencia (Automático/Claro/Oscuro).
// La impresión siempre sale en blanco (la piel oscura solo aplica en pantalla).
initTema()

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
