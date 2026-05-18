import { create } from 'zustand'

const SIDEBAR_WIDTH_KEY = 'odyseya-pp.sidebar.width'
const SIDEBAR_OPEN_KEY = 'odyseya-pp.sidebar.open'

type LeftPanelState = {
  open: boolean
  width: string
  setLeftPanel: (open: boolean) => void
  setLeftPanelWidth: (width: string) => void
}

const getStoredBoolean = (key: string, fallback: boolean) => {
  if (typeof localStorage === 'undefined') return fallback
  const value = localStorage.getItem(key)
  if (value === null) return fallback
  return value === 'true'
}

const getStoredWidth = (key: string, fallback: string) => {
  if (typeof localStorage === 'undefined') return fallback
  return localStorage.getItem(key) ?? fallback
}

export const useLeftPanel = create<LeftPanelState>()((set) => ({
  open: getStoredBoolean(SIDEBAR_OPEN_KEY, true),
  width: getStoredWidth(SIDEBAR_WIDTH_KEY, '15rem'),
  setLeftPanel: (open) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SIDEBAR_OPEN_KEY, String(open))
    }
    set({ open })
  },
  setLeftPanelWidth: (width) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, width)
    }
    set({ width })
  },
}))
