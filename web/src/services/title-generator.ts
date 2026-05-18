import { odysseyClient } from '@/services/odyssey-client'
import { useChatTitleStore } from '@/stores/chat-title-store'

/**
 * Generate a short chat title from the first user message.
 * Uses the Oddyssey server's LLM to summarize into 3-6 words.
 * Runs fire-and-forget — failures are silently ignored.
 */
export async function generateChatTitle(
  sessionId: string,
  firstMessage: string
): Promise<void> {
  // Skip if title already exists
  const existing = useChatTitleStore.getState().getTitle(sessionId)
  if (existing) return

  // Set a temporary title immediately so it shows while generating
  const preview = firstMessage.slice(0, 40) + (firstMessage.length > 40 ? '...' : '')
  useChatTitleStore.getState().setTitle(sessionId, preview)

  try {
    // Create a throwaway session for title generation
    const titleSession = await odysseyClient.createSession()
    const prompt = `Generate a very short title (3-6 words, no quotes, no punctuation at the end) that summarizes this user message. Only respond with the title, nothing else.\n\nUser message: "${firstMessage.slice(0, 500)}"`

    const response = await odysseyClient.sendMessage(
      titleSession.session_id,
      prompt
    )

    if (response?.response) {
      // Clean up the title: strip quotes, trim, limit length
      let title = response.response
        .replace(/^["']|["']$/g, '')
        .replace(/\.+$/, '')
        .trim()

      // Limit to reasonable length
      if (title.length > 60) {
        title = title.slice(0, 57) + '...'
      }

      // Only update if we got something meaningful
      if (title.length > 0) {
        useChatTitleStore.getState().setTitle(sessionId, title)
      }
    }

    // Clean up the title generation session
    odysseyClient.deleteSession(titleSession.session_id).catch(() => {})
  } catch {
    // Title generation is best-effort — keep the preview title
  }
}
