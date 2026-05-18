import { create } from 'zustand'

type ChannelLlmSelection = {
  provider: string
  model: string
}

type ChatLlmStore = {
  channelOverrides: Record<string, ChannelLlmSelection>
  setChannelOverride: (channelId: string, provider: string, model: string) => void
  clearChannelOverride: (channelId: string) => void
}

export const useChatLlmStore = create<ChatLlmStore>()((set) => ({
  channelOverrides: {},
  setChannelOverride: (channelId, provider, model) =>
    set((state) => ({
      channelOverrides: {
        ...state.channelOverrides,
        [channelId]: { provider, model },
      },
    })),
  clearChannelOverride: (channelId) =>
    set((state) => {
      const channelOverrides = { ...state.channelOverrides }
      delete channelOverrides[channelId]
      return { channelOverrides }
    }),
}))
