import { create } from 'zustand'

type StreamState = {
  available: boolean
  setAvailable: (available: boolean) => void
}

export const useStreamStore = create<StreamState>()((set) => ({
  available: true,
  setAvailable: (available) => set({ available }),
}))
