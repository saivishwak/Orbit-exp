import { create } from 'zustand'

type PendingPromptState = {
  pending: Record<string, string>
  setPending: (sessionId: string, prompt: string) => void
  consumePending: (sessionId: string) => string | undefined
}

export const usePendingPrompt = create<PendingPromptState>()((set, get) => ({
  pending: {},
  setPending: (sessionId, prompt) =>
    set((state) => ({
      pending: { ...state.pending, [sessionId]: prompt },
    })),
  consumePending: (sessionId) => {
    const current = get().pending[sessionId]
    if (current === undefined) return undefined
    set((state) => {
      const next = { ...state.pending }
      delete next[sessionId]
      return { pending: next }
    })
    return current
  },
}))
