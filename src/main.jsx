import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { StoreProvider } from './store/StoreContext'
import { ToastProvider } from './components/Toast'
import ErrorBoundary from './components/ErrorBoundary'
import { recarregarUmaVez } from './lib/recarregar'
// Inter e Sora vêm com o site (antes eram do Google Fonts: duas conexões a mais
// e um CSS que travava a primeira pintura).
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/sora/wght.css'
import './index.css'

// Arquivo de uma versão antiga do site que não existe mais (houve publicação
// nova com o site aberto): recarrega uma vez em vez de quebrar.
window.addEventListener('vite:preloadError', (e) => {
  if (recarregarUmaVez()) e.preventDefault()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <StoreProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </StoreProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
)
