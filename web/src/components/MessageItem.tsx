import { memo } from 'react'
import { ArrowBendUpLeft, Warning } from '@phosphor-icons/react'

import { RenderMarkdown } from '@app/components/RenderMarkdown'
import { ToolExecutionBlock } from '@app/components/ToolExecutionBlock'
import { UserIcon } from '@app/components/UserIcon'
import type { ChatMessage } from '@/types/chat'

function MessageItemComponent({
  message,
  isLast,
  onReply,
}: {
  message: ChatMessage
  isLast: boolean
  onReply?: (message: ChatMessage) => void
}) {
  const isStreamingAssistant = isLast && message.status === 'streaming' && message.role !== 'user' && message.role !== 'tool'
  const isErrorMessage = message.role === 'system' || message.status === 'error'

  if (message.role === 'tool') {
    if (!message.toolCall) return null

    return (
      <div className="flex w-full justify-start">
        <div className="flex w-full flex-col py-4 pl-0 pr-4">
          <div className="flex items-center gap-x-5">
            <UserIcon role="tool" />
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
                <Warning size={14} />
                <span>{message.author?.name ?? 'Tool execution'}</span>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/5 p-3 light:border-[var(--theme-sidebar-border)] light:bg-[var(--theme-bg-chat-input)]">
                <ToolExecutionBlock toolCall={message.toolCall} content={message.content || undefined} />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (message.role === 'user') {
    return (
      <div className="group flex w-full justify-end">
        <div className="flex flex-col items-end px-4 py-4">
          <div className="max-w-[600px] rounded-[20px] rounded-br-none bg-zinc-800 px-4 py-3.5 light:bg-[var(--theme-home-bg-card)] [&_p]:m-0">
            {message.replyTo ? (
              <div className="mb-2 text-xs text-white/60 light:text-[var(--theme-text-secondary)]">Replying to {message.replyTo.authorName}</div>
            ) : null}
            <div className="text-sm leading-6 text-white light:text-[var(--theme-text-primary)]">
              <RenderMarkdown content={message.content} />
            </div>
          </div>

          {onReply ? (
            <button
              type="button"
              onClick={() => onReply(message)}
              className="mt-2 opacity-0 transition-opacity group-hover:opacity-100"
              aria-label="Reply to message"
            >
              <ArrowBendUpLeft size={16} className="text-white/50 hover:text-white light:text-[var(--theme-text-secondary)] light:hover:text-[var(--theme-text-primary)]" />
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="group flex w-full justify-start">
      <div className="flex w-full flex-col py-4 pl-0 pr-4">
        <div className="flex items-center gap-x-5 px-4 md:px-0">
          <UserIcon role={message.role} />

          <div className="flex min-w-0 flex-1 flex-col gap-y-1 break-words">
            {isErrorMessage ? (
              <div className="mb-1 flex items-center gap-2 text-xs font-medium text-amber-300 light:text-amber-700">
                <Warning size={14} />
                <span>{message.author?.name ?? 'Runtime error'}</span>
              </div>
            ) : null}

            {message.replyTo ? (
              <div className="text-xs text-white/60 light:text-[var(--theme-text-secondary)]">Replying to {message.replyTo.authorName}</div>
            ) : null}

            {message.content ? (
              <div
                className={
                  isErrorMessage
                    ? 'markdown whitespace-pre-line rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm font-normal text-amber-100 light:border-amber-200 light:bg-amber-50 light:text-amber-900'
                    : 'markdown whitespace-pre-line text-sm font-normal text-white light:text-[var(--theme-text-primary)]'
                }
              >
                <RenderMarkdown content={message.content} />
              </div>
            ) : isStreamingAssistant ? (
              <div className="mt-3 ml-1 dot-falling light:invert" />
            ) : null}

            {isStreamingAssistant && message.content ? <div className="mt-3 ml-1 dot-falling light:invert" /> : null}

            {onReply ? (
              <button
                type="button"
                onClick={() => onReply(message)}
                className="mt-1 w-fit opacity-0 transition-opacity group-hover:opacity-100"
                aria-label="Reply to message"
              >
                <ArrowBendUpLeft size={16} className="text-white/50 hover:text-white light:text-[var(--theme-text-secondary)] light:hover:text-[var(--theme-text-primary)]" />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

export const MessageItem = memo(MessageItemComponent)
