import React from 'react'
import ReactDOM from 'react-dom/client'

import App from '@app/App'
import { ODYSSEY_LOGO_URL } from '@/constants/assets'
import '@/index.css'

const setupMobileViewport = () => {
  const isMobile =
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    window.matchMedia('(max-width: 768px)').matches

  if (isMobile) {
    const viewportMeta = document.querySelector('meta[name="viewport"]')
    if (viewportMeta) {
      viewportMeta.setAttribute(
        'content',
        'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover',
      )
    }

    const style = document.createElement('style')
    style.textContent = `
      body {
        padding-top: env(safe-area-inset-top);
        padding-bottom: env(safe-area-inset-bottom);
        padding-left: env(safe-area-inset-left);
        padding-right: env(safe-area-inset-right);
      }

      #root {
        min-height: calc(100vh - env(safe-area-inset-top) - env(safe-area-inset-bottom));
      }

      input, textarea, select {
        font-size: 16px !important;
      }
    `
    document.head.appendChild(style)
  }
}

const preventDefaultFileDrop = () => {
  document.addEventListener('dragover', (event) => event.preventDefault())
  document.addEventListener('drop', (event) => event.preventDefault())
}

const applyAppLogos = () => {
  const loaderImage = document.querySelector<HTMLImageElement>('#initial-loader img')
  if (loaderImage) {
    loaderImage.src = ODYSSEY_LOGO_URL
  }

  const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')
  for (const link of iconLinks) {
    link.href = ODYSSEY_LOGO_URL
  }
}

setupMobileViewport()
preventDefaultFileDrop()
applyAppLogos()

const rootElement = document.getElementById('root')
if (rootElement && !rootElement.innerHTML) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}
