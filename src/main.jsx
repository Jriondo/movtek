import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { EmpresaProvider } from './context/EmpresaContext.jsx'
import { BASENAME } from './lib/baseUrl'
import { esStandalone } from './lib/pwa'

// En la app instalada / APK, toda la interfaz usa la piel OSCURA (tiñe con el color de la empresa).
// En el navegador de escritorio se mantiene clara. La impresión siempre sale en blanco.
try { if (esStandalone()) document.documentElement.classList.add('movtek-dark') } catch {}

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
