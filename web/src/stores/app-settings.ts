import { create } from 'zustand'
import { persist } from 'zustand/middleware'

type ThemeMode = 'system' | 'light' | 'dark'

type AppSettingsState = {
  theme: ThemeMode
  setTheme: (theme: ThemeMode) => void
}

export const useAppSettings = create<AppSettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    {
      name: 'odyseya-pp.settings',
    }
  )
)

export type { ThemeMode }
