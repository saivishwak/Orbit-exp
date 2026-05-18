import { useEffect, type PropsWithChildren } from 'react'
import { Toaster } from 'sonner'

import { useAppSettings } from '@/stores/app-settings'

const FONT_SIZE_KEY = 'odyseya-pp.interface.fontSize'

function ThemeController() {
  const theme = useAppSettings((state) => state.theme)

  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches)
      root.dataset.theme = isDark ? 'dark' : 'light'
      root.classList.toggle('dark', isDark)
    }

    applyTheme()
    media.addEventListener('change', applyTheme)

    return () => media.removeEventListener('change', applyTheme)
  }, [theme])

  return null
}

function InterfaceController() {
  useEffect(() => {
    const root = document.documentElement
    const fontSize = localStorage.getItem(FONT_SIZE_KEY) ?? '16px'
    root.style.setProperty('--font-size-base', fontSize)
  }, [])

  return null
}

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <>
      <ThemeController />
      <InterfaceController />
      {children}
      <Toaster richColors closeButton position="top-right" />
    </>
  )
}
