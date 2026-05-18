import type { Uuid } from '@/types/odyssey'

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool'

export type ChatAuthor = {
  name: string
  memberId?: Uuid
  agentId?: string
  bundleRef?: string
  isDefault?: boolean
}

export type ReplyReference = {
  id: Uuid
  authorName: string
  content: string
}

export type ToolCallRecord = {
  id: Uuid
  name: string
  input?: unknown
  output?: unknown
  status: 'pending' | 'running' | 'complete' | 'error'
  startedAt?: string
  completedAt?: string
}

export type ChatMessage = {
  id: Uuid
  role: ChatRole
  content: string
  createdAt: string
  status?: 'streaming' | 'ready' | 'error'
  author?: ChatAuthor
  replyTo?: ReplyReference
  toolCall?: ToolCallRecord
}

export type ChatThread = {
  id: Uuid
  messages: ChatMessage[]
}
