import { create } from 'zustand'

import { odysseyClient } from '@/services/odyssey-client'
import type { InstalledAgentSummary } from '@/types/odyssey'

type AgentStore = {
  agents: InstalledAgentSummary[]
  selectedAgentId?: string
  loading: boolean
  error?: string
  setSelectedAgent: (agentId?: string) => void
  refreshAgents: () => Promise<void>
}

export const useAgentStore = create<AgentStore>()((set, get) => ({
  agents: [],
  selectedAgentId: undefined,
  loading: false,
  error: undefined,
  setSelectedAgent: (selectedAgentId) => set({ selectedAgentId }),
  refreshAgents: async () => {
    set({ loading: true })

    try {
      const agents = await odysseyClient.listInstalledAgents()
      const currentSelection = get().selectedAgentId
      const selectedAgentId =
        agents.find((agent) => agent.key === currentSelection)?.key ??
        agents.find((agent) => agent.is_default)?.key ??
        agents[0]?.key

      set({
        agents,
        selectedAgentId,
        error: undefined,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load agents'
      set({
        agents: [],
        selectedAgentId: undefined,
        error: message,
      })
    } finally {
      set({ loading: false })
    }
  },
}))
