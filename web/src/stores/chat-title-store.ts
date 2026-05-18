import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Uuid } from '@/types/odyssey'

type ChatTitleStore = {
  titles: Record<Uuid, string>
  /** Set or update the title for a session */
  setTitle: (sessionId: Uuid, title: string) => void
  /** Get the title for a session (returns undefined if not set) */
  getTitle: (sessionId: Uuid) => string | undefined
  /** Remove the title entry when a session is deleted */
  removeTitle: (sessionId: Uuid) => void
}

export const useChatTitleStore = create<ChatTitleStore>()(
  persist(
    (set, get) => ({
      titles: {},
      setTitle: (sessionId, title) =>
        set((state) => ({
          titles: { ...state.titles, [sessionId]: title },
        })),
      getTitle: (sessionId) => get().titles[sessionId],
      removeTitle: (sessionId) =>
        set((state) => {
          const next = { ...state.titles }
          delete next[sessionId]
          return { titles: next }
        }),
    }),
    {
      name: 'odyseya-pp.chat-titles',
    }
  )
)
