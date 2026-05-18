import { create } from 'zustand'

import { odysseyClient } from '@/services/odyssey-client'
import type { ChannelSummary } from '@/types/odyssey'

type ChannelStore = {
  channels: ChannelSummary[]
  selectedChannelId?: string
  loading: boolean
  error?: string
  selectChannel: (channelId?: string) => void
  upsertChannel: (channel: ChannelSummary) => void
  refreshChannels: () => Promise<void>
  createChannel: (name: string) => Promise<ChannelSummary>
  deleteChannel: (channelId: string) => Promise<void>
}

const selectExistingChannel = (channels: ChannelSummary[], currentId?: string) =>
  channels.find((channel) => channel.id === currentId)?.id ?? channels[0]?.id

export const useChannelStore = create<ChannelStore>()((set, get) => ({
  channels: [],
  selectedChannelId: undefined,
  loading: false,
  error: undefined,
  selectChannel: (selectedChannelId) => set({ selectedChannelId }),
  upsertChannel: (channel) =>
    set((state) => ({
      channels: state.channels.some((entry) => entry.id === channel.id)
        ? state.channels.map((entry) => (entry.id === channel.id ? channel : entry))
        : [...state.channels, channel],
    })),
  refreshChannels: async () => {
    set({ loading: true })

    try {
      const channels = await odysseyClient.listChannels()
      set({
        channels,
        selectedChannelId: selectExistingChannel(channels, get().selectedChannelId),
        error: undefined,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load workspaces'
      set({ channels: [], selectedChannelId: undefined, error: message })
      throw error
    } finally {
      set({ loading: false })
    }
  },
  createChannel: async (name) => {
    const channel = await odysseyClient.createChannel(name)
    set((state) => ({
      channels: [...state.channels, channel],
      selectedChannelId: channel.id,
      error: undefined,
    }))
    return channel
  },
  deleteChannel: async (channelId) => {
    await odysseyClient.deleteChannel(channelId)
    set((state) => {
      const channels = state.channels.filter((channel) => channel.id !== channelId)
      return {
        channels,
        selectedChannelId:
          state.selectedChannelId === channelId
            ? channels[0]?.id
            : state.selectedChannelId,
      }
    })
  },
}))
