import { create } from 'zustand'

import { odysseyClient } from '@/services/odyssey-client'
import type { ApprovalDecision } from '@/types/odyssey'

type ApprovalModal = {
  requestId: string
  threadId: string
  memberId: string
  agentId: string
  action: string
  request: Record<string, unknown>
}

type ApprovalState = {
  open: boolean
  current?: ApprovalModal
  showApproval: (modal: ApprovalModal) => void
  dismiss: () => void
  resolve: (decision: ApprovalDecision) => Promise<void>
}

export const useApprovalStore = create<ApprovalState>()((set, get) => ({
  open: false,
  current: undefined,
  showApproval: (modal) => set({ open: true, current: modal }),
  dismiss: () => set({ open: false, current: undefined }),
  resolve: async (decision) => {
    const current = get().current
    if (!current) return

    await odysseyClient.resolvePermission(current.requestId, decision)
    set({ open: false, current: undefined })
  },
}))
