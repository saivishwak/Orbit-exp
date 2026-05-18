import { useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'

import { useApprovalStore } from '@/stores/approval-store'
import { useMessageStore } from '@/stores/message-store'
import { useStreamStore } from '@/stores/stream-store'
import type { ChatAuthor, ChatMessage } from '@/types/chat'
import type { OdysseyEventMsg } from '@/types/odyssey'

const normalizeToolOutput = (value: unknown) => {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

const toAuthor = (event: OdysseyEventMsg): ChatAuthor => ({
  memberId: event.member.id,
  name: event.member.display_name,
  agentId: event.member.agent_id,
  bundleRef: event.member.bundle_ref,
  isDefault: event.member.is_default,
})

export function useSessionStream(threadId?: string) {
  const appendMessage = useMessageStore((state) => state.appendMessage)
  const updateMessage = useMessageStore((state) => state.updateMessage)
  const upsertStreamingAssistant = useMessageStore((state) => state.upsertStreamingAssistant)
  const showApproval = useApprovalStore((state) => state.showApproval)
  const setStreamAvailable = useStreamStore((state) => state.setAvailable)

  useEffect(() => {
    if (!threadId) return

    const assistantDeltaBuffer = new Map<string, { delta: string; author: ChatAuthor }>()
    const toolDeltaBuffer = new Map<string, string>()
    const execDeltaBuffer = new Map<string, string>()
    let flushFrame: number | undefined
    let unlisten: (() => void) | undefined

    const flushPendingDeltas = () => {
      flushFrame = undefined

      for (const [messageId, value] of assistantDeltaBuffer) {
        upsertStreamingAssistant(threadId, messageId, value.delta, value.author)
      }
      assistantDeltaBuffer.clear()

      for (const [messageId, delta] of toolDeltaBuffer) {
        updateMessage(threadId, messageId, (message) => ({
          ...message,
          content: message.content + delta,
          status: 'streaming',
          toolCall: message.toolCall
            ? {
                ...message.toolCall,
                output: `${message.toolCall.output ?? ''}${delta}`,
              }
            : message.toolCall,
        }))
      }
      toolDeltaBuffer.clear()

      for (const [messageId, delta] of execDeltaBuffer) {
        updateMessage(threadId, messageId, (message) => ({
          ...message,
          content: message.content + delta,
        }))
      }
      execDeltaBuffer.clear()
    }

    const scheduleFlush = () => {
      if (flushFrame !== undefined) return
      flushFrame = requestAnimationFrame(flushPendingDeltas)
    }

    const handleEvent = (event: OdysseyEventMsg) => {
      if (event.thread_id !== threadId) return
      const payload = event.payload

      switch (payload.type) {
        case 'agent_message_delta': {
          const messageId = payload.payload.turn_id
          const nextDelta = `${assistantDeltaBuffer.get(messageId)?.delta ?? ''}${payload.payload.delta}`
          assistantDeltaBuffer.set(messageId, { delta: nextDelta, author: toAuthor(event) })
          scheduleFlush()
          return
        }
        case 'turn_completed': {
          flushPendingDeltas()
          const messageId = payload.payload.turn_id
          const existing = useMessageStore.getState().messages[threadId]?.some((message) => message.id === messageId)
          if (existing) {
            updateMessage(threadId, messageId, (message) => ({
              ...message,
              content: payload.payload.message,
              status: 'ready',
              author: message.author ?? toAuthor(event),
            }))
          } else {
            appendMessage(threadId, {
              id: messageId,
              role: 'assistant',
              content: payload.payload.message,
              createdAt: event.created_at,
              status: 'ready',
              author: toAuthor(event),
            })
          }
          return
        }
        case 'tool_call_started': {
          const toolMessage: ChatMessage = {
            id: payload.payload.tool_call_id,
            role: 'tool',
            content: '',
            createdAt: event.created_at,
            status: 'streaming',
            author: toAuthor(event),
            toolCall: {
              id: payload.payload.tool_call_id,
              name: payload.payload.tool_name,
              input: payload.payload.arguments,
              status: 'running',
              startedAt: event.created_at,
            },
          }
          appendMessage(threadId, toolMessage)
          return
        }
        case 'tool_call_delta': {
          const messageId = payload.payload.tool_call_id
          toolDeltaBuffer.set(
            messageId,
            `${toolDeltaBuffer.get(messageId) ?? ''}${normalizeToolOutput(payload.payload.delta)}`,
          )
          scheduleFlush()
          return
        }
        case 'tool_call_finished': {
          flushPendingDeltas()
          updateMessage(threadId, payload.payload.tool_call_id, (message) => ({
            ...message,
            status: payload.payload.success ? 'ready' : 'error',
            toolCall: message.toolCall
              ? {
                  ...message.toolCall,
                  status: payload.payload.success ? 'complete' : 'error',
                  output: payload.payload.result,
                  completedAt: event.created_at,
                }
              : message.toolCall,
          }))
          return
        }
        case 'exec_command_begin': {
          appendMessage(threadId, {
            id: payload.payload.exec_id,
            role: 'tool',
            content: '',
            createdAt: event.created_at,
            status: 'streaming',
            author: toAuthor(event),
            toolCall: {
              id: payload.payload.exec_id,
              name: payload.payload.command.join(' '),
              input: {
                cwd: payload.payload.cwd,
                command: payload.payload.command,
              },
              status: 'running',
              startedAt: event.created_at,
            },
          })
          return
        }
        case 'exec_command_output_delta': {
          const messageId = payload.payload.exec_id
          execDeltaBuffer.set(messageId, `${execDeltaBuffer.get(messageId) ?? ''}${payload.payload.delta}`)
          scheduleFlush()
          return
        }
        case 'exec_command_end': {
          flushPendingDeltas()
          updateMessage(threadId, payload.payload.exec_id, (message) => ({
            ...message,
            status: payload.payload.exit_code === 0 ? 'ready' : 'error',
            toolCall: message.toolCall
              ? {
                  ...message.toolCall,
                  status: payload.payload.exit_code === 0 ? 'complete' : 'error',
                  completedAt: event.created_at,
                }
              : message.toolCall,
          }))
          return
        }
        case 'permission_requested': {
          showApproval({
            requestId: payload.payload.request_id,
            threadId: event.thread_id,
            memberId: event.member.id,
            agentId: event.member.agent_id,
            action: payload.payload.action,
            request: payload.payload.request,
          })
          return
        }
        case 'error': {
          flushPendingDeltas()

          const turnId = payload.payload.turn_id ?? undefined
          if (turnId) {
            const existing = useMessageStore.getState().messages[threadId]?.some((message) => message.id === turnId)
            if (existing) {
              updateMessage(threadId, turnId, (message) => ({
                ...message,
                status: 'error',
              }))
            }
          }

          appendMessage(threadId, {
            id: event.id,
            role: 'system',
            content: payload.payload.message,
            createdAt: event.created_at,
            status: 'error',
            author: {
              ...toAuthor(event),
              name: event.member.display_name || 'System',
            },
          })
          toast.error(payload.payload.message)
          return
        }
        default:
          return
      }
    }

    setStreamAvailable(true)

    void listen<OdysseyEventMsg>('odyssey_event', (event) => {
      handleEvent(event.payload as OdysseyEventMsg)
    })
      .then((dispose) => {
        unlisten = dispose
      })
      .catch(() => setStreamAvailable(false))

    return () => {
      if (flushFrame !== undefined) cancelAnimationFrame(flushFrame)
      flushPendingDeltas()
      setStreamAvailable(false)
      unlisten?.()
    }
  }, [
    appendMessage,
    setStreamAvailable,
    showApproval,
    threadId,
    updateMessage,
    upsertStreamingAssistant,
  ])
}
