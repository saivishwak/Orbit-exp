import { create } from 'zustand'

import { odysseyClient } from '@/services/odyssey-client'
import type { AddThreadMembersInput, CreateThreadInput, ThreadDetail, ThreadMember, ThreadSummary, Uuid } from '@/types/odyssey'

type ThreadStore = {
  threadsByChannel: Record<Uuid, ThreadSummary[]>
  currentThread?: ThreadDetail
  currentThreadId?: Uuid
  loading: boolean
  error?: string
  setCurrentThreadId: (threadId?: Uuid) => void
  refreshThreads: (channelId: Uuid) => Promise<ThreadSummary[]>
  loadThread: (threadId: Uuid) => Promise<ThreadDetail>
  createThread: (input: CreateThreadInput) => Promise<ThreadDetail>
  addThreadMembers: (input: AddThreadMembersInput) => Promise<ThreadDetail>
  deleteThread: (threadId: Uuid, channelId: Uuid) => Promise<void>
  clearChannel: (channelId: Uuid) => void
}

const toTimestamp = (value: string) => {
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

const sortThreads = (threads: ThreadSummary[]) =>
  [...threads].sort((left, right) => toTimestamp(right.last_message_at) - toTimestamp(left.last_message_at))

const upsertThread = (threads: ThreadSummary[], nextThread: ThreadSummary) => {
  const existingIndex = threads.findIndex((thread) => thread.id === nextThread.id)
  if (existingIndex === -1) {
    return sortThreads([...threads, nextThread])
  }

  const next = [...threads]
  next[existingIndex] = nextThread
  return sortThreads(next)
}

const getDefaultMemberName = (members: ThreadMember[], defaultMemberId: string) =>
  members.find((member) => member.id === defaultMemberId)?.display_name ??
  members[0]?.display_name ??
  'Agent'

const toThreadSummary = (thread: ThreadDetail): ThreadSummary => ({
  id: thread.id,
  channel_id: thread.channel_id,
  title: thread.title,
  thread_kind: thread.thread_kind,
  member_count: thread.members.length,
  default_member_id: thread.default_member_id,
  default_member_name: getDefaultMemberName(thread.members, thread.default_member_id),
  created_at: thread.created_at,
  updated_at: thread.updated_at,
  last_message_at: thread.last_message_at,
})

export const useThreadStore = create<ThreadStore>()((set, get) => ({
  threadsByChannel: {},
  currentThread: undefined,
  currentThreadId: undefined,
  loading: false,
  error: undefined,
  setCurrentThreadId: (currentThreadId) => set({ currentThreadId }),
  refreshThreads: async (channelId) => {
    set({ loading: true })

    try {
      const threads = sortThreads(await odysseyClient.listThreads(channelId))
      const currentThread = get().currentThread
      const currentThreadId = get().currentThreadId

      set((state) => ({
        threadsByChannel: {
          ...state.threadsByChannel,
          [channelId]: threads,
        },
        currentThread:
          currentThread?.channel_id === channelId &&
          currentThreadId &&
          !threads.some((thread) => thread.id === currentThreadId)
            ? undefined
            : currentThread,
        currentThreadId:
          currentThread?.channel_id === channelId &&
          currentThreadId &&
          !threads.some((thread) => thread.id === currentThreadId)
            ? undefined
            : currentThreadId,
        error: undefined,
      }))

      return threads
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load threads'
      set({ error: message })
      throw error
    } finally {
      set({ loading: false })
    }
  },
  loadThread: async (threadId) => {
    const thread = await odysseyClient.getThread(threadId)
    set({ currentThread: thread, currentThreadId: thread.id, error: undefined })
    return thread
  },
  createThread: async (input) => {
    const thread = await odysseyClient.createThread(input)
    const summary = toThreadSummary(thread)

    set((state) => ({
      threadsByChannel: {
        ...state.threadsByChannel,
        [thread.channel_id]: upsertThread(state.threadsByChannel[thread.channel_id] ?? [], summary),
      },
      currentThread: thread,
      currentThreadId: thread.id,
      error: undefined,
    }))

    return thread
  },
  addThreadMembers: async (input) => {
    const thread = await odysseyClient.addThreadMembers(input)
    const summary = toThreadSummary(thread)

    set((state) => ({
      threadsByChannel: {
        ...state.threadsByChannel,
        [thread.channel_id]: upsertThread(state.threadsByChannel[thread.channel_id] ?? [], summary),
      },
      currentThread:
        state.currentThreadId === thread.id || state.currentThread?.id === thread.id ? thread : state.currentThread,
      error: undefined,
    }))

    return thread
  },
  deleteThread: async (threadId, channelId) => {
    await odysseyClient.deleteThread(threadId)
    set((state) => ({
      threadsByChannel: {
        ...state.threadsByChannel,
        [channelId]: (state.threadsByChannel[channelId] ?? []).filter((thread) => thread.id !== threadId),
      },
      currentThread: state.currentThreadId === threadId ? undefined : state.currentThread,
      currentThreadId: state.currentThreadId === threadId ? undefined : state.currentThreadId,
    }))
  },
  clearChannel: (channelId) =>
    set((state) => {
      const nextThreadsByChannel = { ...state.threadsByChannel }
      delete nextThreadsByChannel[channelId]

      const shouldClearCurrent = state.currentThread?.channel_id === channelId
      return {
        threadsByChannel: nextThreadsByChannel,
        currentThread: shouldClearCurrent ? undefined : state.currentThread,
        currentThreadId: shouldClearCurrent ? undefined : state.currentThreadId,
      }
    }),
}))
