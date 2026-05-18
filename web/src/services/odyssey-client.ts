import { invoke, isTauri as tauriIsTauri } from '@tauri-apps/api/core'

import type { ChatAuthor, ChatMessage, ChatRole } from '@/types/chat'
import type {
  AddThreadMembersInput,
  AppInfo,
  AppMetrics,
  ApprovalDecision,
  ApprovalRequest,
  ChannelSummary,
  CreateThreadInput,
  EventMsg,
  InstalledAgentSummary,
  LlmPreferenceSettings,
  ProviderModelSummary,
  Session,
  SessionSummary,
  SendThreadMessageResponse,
  ThreadDetail,
  ThreadMessage,
  ThreadMessageRole,
  ThreadSummary,
  UpdateChannelDefaultAgentInput,
  UpdateChannelLlmPreferenceInput,
  UpdateLlmPreferencesInput,
} from '@/types/odyssey'

type CreateSessionResponse = { session_id: string }
type RunResponse = { session_id: string; response: string }

const isTauri = tauriIsTauri()

export const isTauriRuntime = isTauri

const defaultServerUrl =
  typeof DEFAULT_ODYSSEY_SERVER !== 'undefined'
    ? DEFAULT_ODYSSEY_SERVER
    : 'http://127.0.0.1:9922'

const buildUrl = (baseUrl: string, path: string) => {
  const trimmed = baseUrl.replace(/\/$/, '')
  return `${trimmed}${path}`
}

const requestJson = async <T>(path: string, init?: RequestInit): Promise<T> => {
  if (isTauri) {
    throw new Error('HTTP request invoked while running inside Tauri')
  }

  const headers = new Headers(init?.headers ?? {})
  headers.set('Content-Type', 'application/json')

  const response = await fetch(buildUrl(defaultServerUrl, path), {
    ...init,
    headers,
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const message = body?.error ?? response.statusText
    throw new Error(message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return response.json() as Promise<T>
}

const formatInvokeError = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') return message
    try {
      return JSON.stringify(error)
    } catch {
      return 'Unknown error'
    }
  }
  return 'Unknown error'
}

const invokeCommand = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
  try {
    return (await invoke(command, args)) as T
  } catch (error) {
    const message = formatInvokeError(error)
    console.error(`Tauri invoke failed: ${command}`, error)
    throw new Error(message)
  }
}

const unsupportedInTauri = (feature: string): never => {
  throw new Error(`${feature} is not available in the embedded Oddyssey runtime`)
}

const openSessionWebSocket = (sessionId: string): WebSocket => {
  const wsBase = defaultServerUrl.replace(/^http/, 'ws').replace(/\/$/, '')
  const socket = new WebSocket(`${wsBase}/session/${sessionId}/stream/ws`)

  return socket
}

const toChatRole = (role: ThreadMessageRole): ChatRole => role

const toChatAuthor = (message: ThreadMessage): ChatAuthor | undefined => {
  const name =
    message.author_name ??
    (message.role === 'user' ? 'You' : message.role === 'system' ? 'System' : message.agent_id ?? 'Agent')

  if (!name && !message.member_id && !message.agent_id && !message.bundle_ref) {
    return undefined
  }

  return {
    name,
    ...(message.member_id ? { memberId: message.member_id } : {}),
    ...(message.agent_id ? { agentId: message.agent_id } : {}),
    ...(message.bundle_ref ? { bundleRef: message.bundle_ref } : {}),
  }
}

const mapThreadMessage = (message: ThreadMessage): ChatMessage => ({
  id: message.id,
  role: toChatRole(message.role),
  content: message.content,
  createdAt: message.created_at,
  status: 'ready',
  author: toChatAuthor(message),
})

export const odysseyClient = {
  getInfo: () =>
    isTauri
      ? invokeCommand<AppInfo>('odyssey_get_info')
      : requestJson<AppInfo>('/info'),
  getMetrics: () =>
    isTauri
      ? invokeCommand<AppMetrics>('odyssey_get_metrics')
      : requestJson<AppMetrics>('/metrics'),

  listInstalledAgents: () =>
    isTauri
      ? invokeCommand<InstalledAgentSummary[]>('odyssey_list_installed_agents')
      : requestJson<InstalledAgentSummary[]>('/agents/installed'),
  listAgentSummaries: () => odysseyClient.listInstalledAgents(),
  getAgentSummary: async (agentId: string) => {
    const agents = await odysseyClient.listInstalledAgents()
    const match = agents.find((agent) => agent.key === agentId || agent.agent_id === agentId)
    if (!match) {
      throw new Error('agent not found')
    }
    return match
  },

  listChannels: () =>
    isTauri
      ? invokeCommand<ChannelSummary[]>('odyssey_list_channels')
      : requestJson<ChannelSummary[]>('/channels'),
  createChannel: (name: string) =>
    isTauri
      ? invokeCommand<ChannelSummary>('odyssey_create_channel', {
          input: { name },
        })
      : requestJson<ChannelSummary>('/channels', {
          method: 'POST',
          body: JSON.stringify({ name }),
        }),
  renameChannel: (channelId: string, name: string) =>
    isTauri
      ? invokeCommand<ChannelSummary>('odyssey_rename_channel', {
          input: { channel_id: channelId, name },
        })
      : requestJson<ChannelSummary>(`/channels/${channelId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name }),
        }),
  deleteChannel: (channelId: string) =>
    isTauri
      ? invokeCommand<void>('odyssey_delete_channel', { channelId })
      : requestJson<void>(`/channels/${channelId}`, {
          method: 'DELETE',
        }),
  getLlmPreferences: () =>
    isTauri
      ? invokeCommand<LlmPreferenceSettings>('odyssey_get_llm_preferences')
      : requestJson<LlmPreferenceSettings>('/settings/llm'),
  updateLlmPreferences: (input: UpdateLlmPreferencesInput) =>
    isTauri
      ? invokeCommand<LlmPreferenceSettings>('odyssey_update_llm_preferences', { input })
      : requestJson<LlmPreferenceSettings>('/settings/llm', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
  listProviderModels: (provider: string, apiKey?: string) =>
    isTauri
      ? invokeCommand<ProviderModelSummary[]>('odyssey_list_provider_models', {
          input: { provider, api_key: apiKey ?? null },
        })
      : requestJson<ProviderModelSummary[]>('/models/provider', {
          method: 'POST',
          body: JSON.stringify({ provider, api_key: apiKey ?? null }),
        }),
  updateChannelLlmPreferences: (input: UpdateChannelLlmPreferenceInput) =>
    isTauri
      ? invokeCommand<ChannelSummary>('odyssey_update_channel_llm_preferences', { input })
      : requestJson<ChannelSummary>(`/channels/${input.channel_id}/llm`, {
          method: 'PATCH',
          body: JSON.stringify({
            chat_provider: input.chat_provider ?? null,
            chat_model: input.chat_model ?? null,
          }),
        }),
  updateChannelDefaultAgent: (input: UpdateChannelDefaultAgentInput) =>
    isTauri
      ? invokeCommand<ChannelSummary>('odyssey_update_channel_default_agent', { input })
      : requestJson<ChannelSummary>(`/channels/${input.channel_id}/default-agent`, {
          method: 'PATCH',
          body: JSON.stringify({
            default_agent_bundle_ref: input.default_agent_bundle_ref ?? null,
            default_agent_id: input.default_agent_id ?? null,
          }),
        }),

  listThreads: (channelId: string) =>
    isTauri
      ? invokeCommand<ThreadSummary[]>('odyssey_list_threads', { channelId })
      : requestJson<ThreadSummary[]>(`/channels/${channelId}/threads`),
  getThread: (threadId: string) =>
    isTauri
      ? invokeCommand<ThreadDetail>('odyssey_get_thread', { threadId })
      : requestJson<ThreadDetail>(`/threads/${threadId}`),
  createThread: (input: CreateThreadInput) =>
    isTauri
      ? invokeCommand<ThreadDetail>('odyssey_create_thread', { input })
      : requestJson<ThreadDetail>('/threads', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
  addThreadMembers: (input: AddThreadMembersInput) =>
    isTauri
      ? invokeCommand<ThreadDetail>('odyssey_add_thread_members', { input })
      : Promise.reject(new Error('Adding thread members is not available in the standalone HTTP client')),
  deleteThread: (threadId: string) =>
    isTauri
      ? invokeCommand<void>('odyssey_delete_thread', { threadId })
      : requestJson<void>(`/threads/${threadId}`, {
          method: 'DELETE',
        }),
  listThreadMessages: async (threadId: string) => {
    const messages = isTauri
      ? await invokeCommand<ThreadMessage[]>('odyssey_list_thread_messages', { threadId })
      : await requestJson<ThreadMessage[]>(`/threads/${threadId}/messages`)

    return messages.map(mapThreadMessage)
  },
  sendThreadMessage: (threadId: string, text: string, chatProvider?: string, chatModel?: string) =>
    isTauri
      ? invokeCommand<SendThreadMessageResponse>('odyssey_send_thread_message', {
          input: {
            thread_id: threadId,
            text,
            chat_provider: chatProvider ?? null,
            chat_model: chatModel ?? null,
          },
        })
      : requestJson<SendThreadMessageResponse>(`/threads/${threadId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            text,
            chat_provider: chatProvider ?? null,
            chat_model: chatModel ?? null,
          }),
        }),
  resolvePermission: (requestId: string, decision: ApprovalDecision) =>
    isTauri
      ? invokeCommand<boolean>('odyssey_resolve_permission', {
          input: { request_id: requestId, decision },
        })
      : requestJson<{ resolved: boolean }>(`/permission/${requestId}`, {
          method: 'POST',
          body: JSON.stringify({ decision }),
        }).then((result) => result.resolved),

  listSessions: () =>
    isTauri
      ? unsupportedInTauri('Session listing')
      : requestJson<SessionSummary[]>('/session'),
  createSession: (agentId?: string) =>
    isTauri
      ? unsupportedInTauri('Session creation')
      : requestJson<CreateSessionResponse>('/session', {
          method: 'POST',
          body: JSON.stringify({ agent_id: agentId ?? null }),
        }),
  getSession: (sessionId: string) =>
    isTauri
      ? unsupportedInTauri('Session loading')
      : requestJson<Session>(`/session/${sessionId}`),
  deleteSession: (sessionId: string) =>
    isTauri
      ? unsupportedInTauri('Session deletion')
      : requestJson<{ deleted: boolean }>(`/session/${sessionId}`, {
          method: 'DELETE',
        }).then((result) => result.deleted),
  sendMessage: (sessionId: string, prompt: string, agentId?: string) =>
    isTauri
      ? unsupportedInTauri('Direct session messaging')
      : requestJson<RunResponse>(`/session/${sessionId}/message`, {
          method: 'POST',
          body: JSON.stringify({ prompt, agent_id: agentId ?? null }),
        }),

  listAgents: async () => (await odysseyClient.listInstalledAgents()).map((agent) => agent.agent_id),
  listTools: async () => [],
  listSkills: async () => [],
  listPendingPermissions: async () => ([] satisfies ApprovalRequest[]),
  openSessionWebSocket: (sessionId: string) => {
    if (isTauri) {
      unsupportedInTauri('WebSocket session streaming')
    }
    return openSessionWebSocket(sessionId)
  },
  parseEventPayload: (data: string): EventMsg | null => {
    try {
      return JSON.parse(data) as EventMsg
    } catch {
      return null
    }
  },
}
