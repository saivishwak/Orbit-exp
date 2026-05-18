import { create } from 'zustand'

import type { ChatAuthor, ChatMessage } from '@/types/chat'
import type { Uuid } from '@/types/odyssey'

type MessageStore = {
  messages: Record<Uuid, ChatMessage[]>
  setThreadMessages: (threadId: Uuid, messages: ChatMessage[]) => void
  appendMessage: (threadId: Uuid, message: ChatMessage) => void
  removeMessage: (threadId: Uuid, messageId: Uuid) => void
  updateMessage: (threadId: Uuid, messageId: Uuid, updater: (message: ChatMessage) => ChatMessage) => void
  upsertStreamingAssistant: (threadId: Uuid, messageId: Uuid, delta: string, author: ChatAuthor) => void
}

const toTimestamp = (value: string) => {
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

const sortMessages = (messages: ChatMessage[]) =>
  [...messages].sort((left, right) => {
    const delta = toTimestamp(left.createdAt) - toTimestamp(right.createdAt)
    return delta === 0 ? left.id.localeCompare(right.id) : delta
  })

const mergeMessages = (existing: ChatMessage[], incoming: ChatMessage[]) => {
  const merged = new Map(existing.map((message) => [message.id, message]))

  for (const message of incoming) {
    const previous = merged.get(message.id)
    merged.set(
      message.id,
      previous
        ? {
            ...previous,
            ...message,
            author: message.author ?? previous.author,
            replyTo: message.replyTo ?? previous.replyTo,
            toolCall: message.toolCall ?? previous.toolCall,
          }
        : message,
    )
  }

  return sortMessages([...merged.values()])
}

export const useMessageStore = create<MessageStore>()((set, get) => ({
  messages: {},
  setThreadMessages: (threadId, messages) =>
    set((state) => ({
      messages: {
        ...state.messages,
        // Persisted thread loads are authoritative snapshots. Replacing here
        // avoids duplicating optimistic client entries and streamed turn IDs
        // after the user leaves and reopens a thread.
        [threadId]: sortMessages(messages),
      },
    })),
  appendMessage: (threadId, message) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: mergeMessages(state.messages[threadId] ?? [], [message]),
      },
    })),
  removeMessage: (threadId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).filter((message) => message.id !== messageId),
      },
    })),
  updateMessage: (threadId, messageId, updater) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [threadId]: (state.messages[threadId] ?? []).map((message) =>
          message.id === messageId ? updater(message) : message,
        ),
      },
    })),
  upsertStreamingAssistant: (threadId, messageId, delta, author) => {
    const existing = get().messages[threadId]?.find((message) => message.id === messageId)

    if (!existing) {
      get().appendMessage(threadId, {
        id: messageId,
        role: 'assistant',
        content: delta,
        createdAt: new Date().toISOString(),
        status: 'streaming',
        author,
      })
      return
    }

    get().updateMessage(threadId, messageId, (message) => ({
      ...message,
      content: `${message.content}${delta}`,
      status: 'streaming',
      author,
    }))
  },
}))
