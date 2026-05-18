import {
  ArrowBendUpLeft,
  ArrowUp,
  At,
  Square,
  X,
} from '@phosphor-icons/react'
import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  size,
  useFloating,
} from '@floating-ui/react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { ReplyReference } from '@/types/chat'

type MentionSuggestion = {
  id: string
  label: string
  detail?: string
}

const getMentionQuery = (value: string, caretIndex: number) => {
  const prefix = value.slice(0, caretIndex)
  const match = prefix.match(/(?:^|\s)@([A-Za-z0-9._-]*)$/)
  if (!match) return null
  return {
    query: match[1].toLowerCase(),
    start: caretIndex - match[1].length - 1,
    end: caretIndex,
  }
}

export function ChatInput({
  className,
  centered,
  disabled,
  isStreaming,
  leadingActions,
  mentionSuggestions,
  onSubmit,
  onStop,
  placeholder,
  replyTo,
  onClearReply,
}: {
  className?: string
  centered?: boolean
  disabled?: boolean
  isStreaming?: boolean
  leadingActions?: React.ReactNode
  mentionSuggestions?: MentionSuggestion[]
  onSubmit: (text: string) => void
  onStop?: () => void
  placeholder?: string
  replyTo?: ReplyReference
  onClearReply?: () => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const referenceRef = useRef<HTMLDivElement | null>(null)
  const [value, setValue] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [mentionState, setMentionState] = useState<{ query: string; start: number; end: number } | null>(null)

  const filteredMentions = useMemo(() => {
    if (!mentionState) return []
    const query = mentionState.query

    return (mentionSuggestions ?? []).filter((suggestion) => {
      if (!query) return true
      return (
        suggestion.id.toLowerCase().includes(query) ||
        suggestion.label.toLowerCase().includes(query) ||
        suggestion.detail?.toLowerCase().includes(query)
      )
    })
  }, [mentionState, mentionSuggestions])

  const mentionOpen = Boolean(mentionState && filteredMentions.length > 0)

  const { refs, floatingStyles } = useFloating({
    open: mentionOpen,
    placement: 'top-start',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(10),
      flip({ fallbackAxisSideDirection: 'start' }),
      size({
        apply({ rects, availableHeight, elements }) {
          Object.assign(elements.floating.style, {
            width: `${rects.reference.width}px`,
            maxHeight: `${Math.max(180, Math.min(320, availableHeight))}px`,
          })
        },
      }),
    ],
  })

  useEffect(() => {
    refs.setReference(referenceRef.current)
  }, [refs])

  const syncHeight = () => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 350)}px`
  }

  useEffect(() => {
    syncHeight()
  }, [])

  useEffect(() => {
    if (!disabled) textareaRef.current?.focus()
  }, [disabled])

  const resetInput = () => {
    setValue('')
    setMentionState(null)
    setActiveIndex(0)
    if (textareaRef.current) {
      textareaRef.current.value = ''
      syncHeight()
    }
  }

  const handleSubmit = () => {
    const trimmed = value.trim()
    if (!trimmed) return
    onSubmit(trimmed)
    resetInput()
  }

  const applyMention = (suggestion: MentionSuggestion) => {
    if (!mentionState || !textareaRef.current) return

    const nextValue = `${value.slice(0, mentionState.start)}@${suggestion.id} ${value.slice(mentionState.end)}`
    setValue(nextValue)
    textareaRef.current.value = nextValue
    const nextCaret = mentionState.start + suggestion.id.length + 2
    textareaRef.current.focus()
    textareaRef.current.setSelectionRange(nextCaret, nextCaret)
    setMentionState(null)
    setActiveIndex(0)
    syncHeight()
  }

  const insertAgentPrefix = () => {
    const nextValue = value.trim().length > 0 ? `${value} @` : '@'
    setValue(nextValue)

    if (textareaRef.current) {
      textareaRef.current.value = nextValue
      textareaRef.current.focus()
      const nextCaret = nextValue.length
      textareaRef.current.setSelectionRange(nextCaret, nextCaret)
      setMentionState(getMentionQuery(nextValue, nextCaret))
      syncHeight()
    }
  }

  return (
    <div
      className={`${centered ? 'relative flex w-full items-center justify-center' : 'fixed bottom-0 left-0 z-10 flex w-full items-center justify-center md:absolute'} ${className ?? ''}`}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          handleSubmit()
        }}
        className={`${centered ? 'flex w-full flex-col items-center gap-y-1 rounded-t-lg' : 'mx-auto flex w-full max-w-[750px] flex-col items-center gap-y-1 rounded-t-lg'}`}
      >
        <div className={`flex items-center rounded-lg md:w-full ${centered ? 'mb-0 w-full' : 'mb-2 w-full'}`}>
          <div ref={referenceRef} className={`relative ${centered ? 'w-full max-w-[750px]' : 'w-[95vw] md:w-[750px]'}`}>
            {mentionOpen ? (
              <FloatingPortal>
                <div
                  ref={refs.setFloating}
                  style={floatingStyles}
                  className="z-[60] overflow-auto rounded-lg border border-[var(--theme-sidebar-border)] bg-[var(--theme-action-menu-bg)] p-1 shadow-[0_12px_24px_rgba(0,0,0,0.28)]"
                >
                  {filteredMentions.map((suggestion, index) => (
                    <button
                      key={suggestion.id}
                      type="button"
                      className={`flex w-full items-start gap-3 rounded-md px-3 py-2 text-left transition-colors ${
                        index === activeIndex ? 'bg-[var(--theme-action-menu-item-hover)]' : 'hover:bg-[var(--theme-action-menu-item-hover)]'
                      }`}
                      onMouseDown={(event) => {
                        event.preventDefault()
                        applyMention(suggestion)
                      }}
                    >
                      <At size={16} className="mt-0.5 shrink-0 text-[var(--theme-text-secondary)]" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[var(--theme-text-primary)]">{suggestion.label}</div>
                        {suggestion.detail ? (
                          <div className="truncate text-xs text-[var(--theme-text-secondary)]">{suggestion.detail}</div>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              </FloatingPortal>
            ) : null}

            <div className="flex flex-col overflow-hidden rounded-[20px] border border-[var(--theme-chat-input-border)] bg-zinc-800 px-5 light:bg-[var(--theme-bg-chat-input)]">
              {replyTo ? (
                <div className="mx-[-20px] flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3 light:border-[var(--theme-chat-input-border)]">
                  <div className="flex min-w-0 items-start gap-2">
                    <ArrowBendUpLeft size={14} className="mt-0.5 shrink-0 text-[var(--theme-text-secondary)]" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-white light:text-[var(--theme-text-primary)]">Replying to {replyTo.authorName}</div>
                      <div className="truncate text-xs text-white/60 light:text-[var(--theme-text-secondary)]">{replyTo.content}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onClearReply?.()}
                    className="rounded-full p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white light:text-[var(--theme-text-secondary)] light:hover:bg-[var(--theme-action-menu-item-hover)] light:hover:text-[var(--theme-text-primary)]"
                    aria-label="Clear reply"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : null}

              <div className="flex items-center">
                <textarea
                  ref={textareaRef}
                  className="max-h-[50vh] w-full flex-grow resize-none border-none bg-transparent pt-[20px] text-white outline-none placeholder:text-white/60 light:text-[var(--theme-text-primary)] light:placeholder:text-[var(--theme-settings-input-placeholder)] md:max-h-[350px] md:min-h-[40px]"
                  rows={1}
                  placeholder={placeholder ?? 'Send message'}
                  disabled={disabled}
                  value={value}
                  onChange={(event) => {
                    const nextValue = event.currentTarget.value
                    setValue(nextValue)
                    setMentionState(getMentionQuery(nextValue, event.currentTarget.selectionStart ?? nextValue.length))
                    setActiveIndex(0)
                    syncHeight()
                  }}
                  onClick={(event) => {
                    setMentionState(getMentionQuery(value, event.currentTarget.selectionStart ?? value.length))
                  }}
                  onKeyDown={(event) => {
                    if (mentionOpen) {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault()
                        setActiveIndex((current) => (current + 1) % filteredMentions.length)
                        return
                      }
                      if (event.key === 'ArrowUp') {
                        event.preventDefault()
                        setActiveIndex((current) => (current - 1 + filteredMentions.length) % filteredMentions.length)
                        return
                      }
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        applyMention(filteredMentions[activeIndex] ?? filteredMentions[0]!)
                        return
                      }
                    }

                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      if (!disabled && !isStreaming) handleSubmit()
                    }
                  }}
                />
              </div>

              <div className="flex items-center justify-between pb-3 pt-3.5">
                <div className="flex items-center gap-x-1">
                  <button
                    type="button"
                    onClick={insertAgentPrefix}
                    className="group relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-none hover:bg-zinc-700 light:hover:bg-[var(--theme-action-menu-item-hover)]"
                    aria-label="Mention agent"
                  >
                    <At
                      size={18}
                      className="pointer-events-none shrink-0 text-zinc-300 group-hover:text-white light:text-[var(--theme-text-secondary)] light:group-hover:text-[var(--theme-text-primary)]"
                    />
                  </button>
                  {leadingActions}
                </div>

                <div className="flex items-center gap-x-2">
                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={() => onStop?.()}
                      disabled={!onStop}
                      className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                        onStop
                          ? 'bg-white text-zinc-800 hover:bg-zinc-200 light:bg-[var(--theme-text-primary)] light:text-[var(--theme-bg-secondary)] light:hover:opacity-85'
                          : 'cursor-not-allowed bg-zinc-600 text-zinc-800 light:bg-[var(--theme-sidebar-item-hover)] light:text-[var(--theme-text-secondary)]'
                      }`}
                      aria-label="Stop generation"
                    >
                      <Square size={14} weight="fill" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={disabled || !value.trim().length}
                      className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                        value.trim().length && !disabled
                          ? 'cursor-pointer bg-white hover:bg-zinc-200 light:bg-[var(--theme-button-primary)] light:hover:opacity-90'
                          : 'cursor-not-allowed bg-zinc-600 light:bg-[var(--theme-sidebar-item-hover)]'
                      }`}
                      aria-label="Send"
                    >
                      <ArrowUp className="pointer-events-none h-[18px] w-[18px] text-zinc-800 light:text-white" weight="bold" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
