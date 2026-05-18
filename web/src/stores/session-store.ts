import { create } from 'zustand'
import { odysseyClient } from '@/services/odyssey-client'
import type { SessionSummary, Uuid } from '@/types/odyssey'

const sortSessions = (sessions: SessionSummary[]) =>
  [...sessions].sort((a, b) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )

type SessionStore = {
  sessions: Record<Uuid, SessionSummary>
  orderedIds: Uuid[]
  currentSessionId?: Uuid
  loading: boolean
  setCurrentSessionId: (id?: Uuid) => void
  refreshSessions: () => Promise<void>
  createSession: (agentId?: string) => Promise<Uuid>
  deleteSession: (sessionId: Uuid) => Promise<void>
  upsertSession: (session: SessionSummary) => void
}

export const useSessionStore = create<SessionStore>()((set, get) => ({
  sessions: {},
  orderedIds: [],
  loading: false,
  setCurrentSessionId: (currentSessionId) => set({ currentSessionId }),
  refreshSessions: async () => {
    set({ loading: true })
    try {
      const sessions = await odysseyClient.listSessions()
      const ordered = sortSessions(sessions)
      const map: Record<Uuid, SessionSummary> = {}
      for (const session of ordered) {
        map[session.id] = session
      }
      set({ sessions: map, orderedIds: ordered.map((s) => s.id) })
    } finally {
      set({ loading: false })
    }
  },
  createSession: async (agentId) => {
    const response = await odysseyClient.createSession(agentId)
    const session: SessionSummary = {
      id: response.session_id,
      agent_id: agentId ?? 'default',
      message_count: 0,
      created_at: new Date().toISOString(),
    }
    get().upsertSession(session)
    return response.session_id
  },
  deleteSession: async (sessionId) => {
    await odysseyClient.deleteSession(sessionId)
    const { sessions, orderedIds, currentSessionId } = get()
    const nextSessions = { ...sessions }
    delete nextSessions[sessionId]
    const nextOrdered = orderedIds.filter((id) => id !== sessionId)
    set({
      sessions: nextSessions,
      orderedIds: nextOrdered,
      currentSessionId: currentSessionId === sessionId ? undefined : currentSessionId,
    })
  },
  upsertSession: (session) => {
    const { sessions, orderedIds } = get()
    const nextSessions = { ...sessions, [session.id]: session }
    const nextIds = orderedIds.includes(session.id)
      ? orderedIds
      : [session.id, ...orderedIds]
    set({ sessions: nextSessions, orderedIds: nextIds })
  },
}))
