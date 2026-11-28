import React, { Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import App from './App'
import CargandoVista from './components/CargandoVista'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={<CargandoVista />}>
      <App />
    </Suspense>
    {/* Visitas anónimas, sin cookies; el script solo existe en los despliegues de Vercel */}
    {import.meta.env.PROD && location.hostname.endsWith('.vercel.app') && <Analytics />}
  </React.StrictMode>,
)

// Cloudflare Web Analytics: también sin cookies. El token es público y solo se carga si se definió al compilar.
const cfAnalyticsToken = import.meta.env.VITE_CF_ANALYTICS_TOKEN
if (
  import.meta.env.PROD &&
  cfAnalyticsToken &&
  !location.hostname.endsWith('.vercel.app') &&
  !location.hostname.endsWith('github.io')
) {
  const beacon = document.createElement('script')
  beacon.defer = true
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  beacon.dataset.cfBeacon = JSON.stringify({ token: cfAnalyticsToken })
  document.head.appendChild(beacon)
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // El bundle vive en <base>/assets/, así que sw.js queda en <base>/ tanto en Vercel (/) como en GitHub Pages (./)
  const bundleUrl = import.meta.url
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', bundleUrl)).catch(() => {
      // Sin service worker la app funciona igual, solo sin modo offline.
    })
  })
}
