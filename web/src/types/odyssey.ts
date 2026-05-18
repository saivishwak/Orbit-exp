export type Uuid = string

export type ApprovalDecision = 'allow_once' | 'allow_always' | 'deny'

export type AgentModelSummary = {
  provider: string
  name: string
}

export type InstalledAgentSummary = {
  key: string
  bundle_ref: string
  bundle_id: string
  bundle_version: string
  bundle_namespace: string
  agent_id: string
  display_name: string
  description?: string | null
  model: AgentModelSummary
  is_default: boolean
}

export type AgentSummary = InstalledAgentSummary

export type ChannelSummary = {
  id: Uuid
  name: string
  chat_provider?: string | null
  chat_model?: string | null
  default_agent_bundle_ref?: string | null
  default_agent_id?: string | null
  created_at: string
  updated_at: string
}

export type LlmPreferenceSettings = {
  LLMProvider: string
  LLMModel?: string | null
  OpenAiKey: boolean
  OpenAiModelPref: string
  LlamaCppModels: LlamaCppModelConfig[]
  LlamaCppHfRepoId: string
  LlamaCppHfFilename: string
  LlamaCppModelName: string
}

export type LlamaCppModelConfig = {
  hfRepoId: string
  hfFilename: string
  modelName: string
}

export type ProviderModelSummary = {
  id: string
  organization: string
  name: string
}

export type UpdateLlmPreferencesInput = {
  LLMProvider?: string
  OpenAiKey?: string
  OpenAiModelPref?: string
  LlamaCppModels?: LlamaCppModelConfig[]
  LlamaCppHfRepoId?: string
  LlamaCppHfFilename?: string
  LlamaCppModelName?: string
}

export type UpdateChannelLlmPreferenceInput = {
  channel_id: Uuid
  chat_provider?: string | null
  chat_model?: string | null
}

export type UpdateChannelDefaultAgentInput = {
  channel_id: Uuid
  default_agent_bundle_ref?: string | null
  default_agent_id?: string | null
}

export type ThreadKind = 'single' | 'group'

export type ThreadSummary = {
  id: Uuid
  channel_id: Uuid
  title: string
  thread_kind: ThreadKind
  member_count: number
  default_member_id: Uuid
  default_member_name: string
  created_at: string
  updated_at: string
  last_message_at: string
}

export type ThreadMember = {
  id: Uuid
  thread_id: Uuid
  bundle_ref: string
  agent_id: string
  display_name: string
  runtime_session_id: string
  is_default: boolean
}

export type ThreadDetail = {
  id: Uuid
  channel_id: Uuid
  title: string
  thread_kind: ThreadKind
  default_member_id: Uuid
  created_at: string
  updated_at: string
  last_message_at: string
  members: ThreadMember[]
}

export type ThreadMessageRole = 'system' | 'user' | 'assistant'

export type ThreadMessage = {
  id: Uuid
  thread_id: Uuid
  role: ThreadMessageRole
  content: string
  created_at: string
  member_id?: Uuid | null
  author_name?: string | null
  agent_id?: string | null
  bundle_ref?: string | null
}

export type CreateThreadMemberInput = {
  bundle_ref: string
  agent_id: string
  display_name?: string
}

export type CreateThreadInput = {
  channel_id: Uuid
  title?: string
  members: CreateThreadMemberInput[]
  default_member_key?: string
}

export type AddThreadMembersInput = {
  thread_id: Uuid
  members: CreateThreadMemberInput[]
}

export type SendThreadMessageResponse = {
  thread_id: Uuid
  target_member_ids: Uuid[]
}

export type AppInfo = {
  version: string
  started_at: string
  uptime_seconds: number
  default_channel_id?: Uuid | null
}

export type AppMetrics = {
  channels_total: number
  threads_total: number
  runtime_sessions_total: number
  messages_total: number
  turns_started: number
  turns_completed: number
  tool_calls: number
  exec_commands: number
  permission_requests: number
  errors: number
  last_event_at?: string | null
}

export type OdysseyEventMember = {
  id: Uuid
  thread_id: Uuid
  bundle_ref: string
  agent_id: string
  display_name: string
  is_default: boolean
}

export type OdysseyEventPayload =
  | { type: 'turn_started'; payload: { turn_id: Uuid; context: Record<string, unknown> } }
  | { type: 'turn_completed'; payload: { turn_id: Uuid; message: string } }
  | { type: 'agent_message_delta'; payload: { turn_id: Uuid; delta: string } }
  | { type: 'reasoning_delta'; payload: { turn_id: Uuid; delta: string } }
  | { type: 'reasoning_section_break'; payload: { turn_id: Uuid } }
  | {
      type: 'tool_call_started'
      payload: {
        turn_id: Uuid
        tool_call_id: Uuid
        tool_name: string
        arguments: unknown
      }
    }
  | {
      type: 'tool_call_delta'
      payload: {
        turn_id: Uuid
        tool_call_id: Uuid
        delta: unknown
      }
    }
  | {
      type: 'tool_call_finished'
      payload: {
        turn_id: Uuid
        tool_call_id: Uuid
        result: unknown
        success: boolean
      }
    }
  | {
      type: 'exec_command_begin'
      payload: {
        turn_id: Uuid
        exec_id: Uuid
        command: string[]
        cwd?: string | null
      }
    }
  | {
      type: 'exec_command_output_delta'
      payload: {
        turn_id: Uuid
        exec_id: Uuid
        stream: 'stdout' | 'stderr'
        delta: string
      }
    }
  | {
      type: 'exec_command_end'
      payload: {
        turn_id: Uuid
        exec_id: Uuid
        exit_code: number
      }
    }
  | {
      type: 'permission_requested'
      payload: {
        turn_id: Uuid
        request_id: Uuid
        action: string
        request: Record<string, unknown>
      }
    }
  | {
      type: 'approval_resolved'
      payload: {
        turn_id: Uuid
        request_id: Uuid
        decision: ApprovalDecision
      }
    }
  | {
      type: 'plan_update'
      payload: { turn_id: Uuid; plan: unknown }
    }
  | {
      type: 'error'
      payload: { turn_id?: Uuid | null; message: string }
    }

export type OdysseyEventMsg = {
  id: Uuid
  thread_id: Uuid
  session_id: Uuid
  created_at: string
  member: OdysseyEventMember
  payload: OdysseyEventPayload
}

export type EventPayload = OdysseyEventPayload
export type EventMsg = OdysseyEventMsg

export type ApprovalRequest = {
  request_id: Uuid
  session_id?: Uuid | null
  thread_id?: Uuid | null
  member_id?: Uuid | null
  agent_id?: string | null
  turn_id?: Uuid | null
  action: string
  request: Record<string, unknown>
}

export type Role = 'system' | 'user' | 'assistant'

export type SessionMessage = {
  role: Role
  content: string
  created_at: string
  parent_tool_use_id?: Uuid | null
}

export type Session = {
  id: Uuid
  agent_id: string
  messages: SessionMessage[]
  created_at: string
}

export type SessionSummary = {
  id: Uuid
  agent_id: string
  message_count: number
  created_at: string
}

export type ServerInfo = AppInfo
export type ServerMetrics = AppMetrics
