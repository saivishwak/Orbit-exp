import { odysseyClient } from '@/services/odyssey-client'
import { useChatLlmStore } from '@/stores/chat-llm-store'
import { useChannelStore } from '@/stores/channel-store'
import { useMessageStore } from '@/stores/message-store'
import type { ChatMessage, ReplyReference } from '@/types/chat'

export function useChatActions() {
  const appendMessage = useMessageStore((state) => state.appendMessage)
  const removeMessage = useMessageStore((state) => state.removeMessage)
  const selectedChannelId = useChannelStore((state) => state.selectedChannelId)
  const selectedOverride = useChatLlmStore((state) =>
    selectedChannelId ? state.channelOverrides[selectedChannelId] : undefined,
  )

  const sendMessage = async ({
    threadId,
    text,
    displayText,
    replyTo,
  }: {
    threadId: string
    text: string
    displayText?: string
    replyTo?: ReplyReference
  }) => {
    const userMessageId = crypto.randomUUID()
    const userMessage: ChatMessage = {
      id: userMessageId,
      role: 'user',
      content: displayText ?? text,
      createdAt: new Date().toISOString(),
      status: 'ready',
      author: { name: 'You' },
      replyTo,
    }

    appendMessage(threadId, userMessage)
    try {
      await odysseyClient.sendThreadMessage(
        threadId,
        text,
        selectedOverride?.provider,
        selectedOverride?.model,
      )
    } catch (error) {
      removeMessage(threadId, userMessageId)
      throw error
    }
  }

  return { sendMessage }
}
