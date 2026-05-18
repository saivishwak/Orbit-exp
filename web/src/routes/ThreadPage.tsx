import { ArrowDown, At, Check, MagnifyingGlass, Plus, UsersThree } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { AgentBrandIcon } from '@app/components/AgentBrandIcon'
import { ChatInput } from '@app/components/ChatInput'
import { ChannelModelPicker } from '@app/components/llm/ChannelModelPicker'
import { MessageItem } from '@app/components/MessageItem'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@app/components/ui'
import { useChatActions } from '@app/hooks/use-chat-actions'
import { useSessionStream } from '@app/hooks/use-session-stream'
import { odysseyClient } from '@/services/odyssey-client'
import { useAgentStore } from '@/stores/agent-store'
import { useChannelStore } from '@/stores/channel-store'
import { useMessageStore } from '@/stores/message-store'
import { usePendingPrompt } from '@/stores/pending-prompt'
import { useThreadStore } from '@/stores/thread-store'
import type { ChatMessage, ReplyReference } from '@/types/chat'
import type { InstalledAgentSummary, ThreadMember } from '@/types/odyssey'

const buildReplyContext = (message: ChatMessage): ReplyReference => ({
  id: message.id,
  authorName: message.author?.name ?? (message.role === 'user' ? 'You' : 'Agent'),
  content: message.content.replace(/\s+/g, ' ').trim().slice(0, 140),
})

const buildPromptWithReply = (replyTo: ReplyReference | undefined, text: string) => {
  if (!replyTo) return text
  return `Reply to ${replyTo.authorName}: "${replyTo.content}"\n\n${text}`
}

const memberRosterKey = (member: Pick<ThreadMember, 'bundle_ref' | 'agent_id'>) => `${member.bundle_ref}::${member.agent_id}`
const installedAgentKey = (agent: Pick<InstalledAgentSummary, 'bundle_ref' | 'agent_id'>) => `${agent.bundle_ref}::${agent.agent_id}`

export default function ThreadPage() {
  const params = useParams<{ threadId: string }>()
  const threadId = params.threadId
  const [replyTo, setReplyTo] = useState<ReplyReference | undefined>()
  const [isAtBottom, setIsAtBottom] = useState(true)
  const [threadReady, setThreadReady] = useState(false)
  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false)
  const [addAgentsOpen, setAddAgentsOpen] = useState(false)
  const [agentSearchQuery, setAgentSearchQuery] = useState('')
  const [selectedAgentKeys, setSelectedAgentKeys] = useState<string[]>([])
  const [addingAgents, setAddingAgents] = useState(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isAtBottomRef = useRef(true)

  const currentThread = useThreadStore((state) => state.currentThread)
  const loadThread = useThreadStore((state) => state.loadThread)
  const addThreadMembers = useThreadStore((state) => state.addThreadMembers)
  const setCurrentThreadId = useThreadStore((state) => state.setCurrentThreadId)
  const threadMessages = useMessageStore((state) => state.messages)
  const setThreadMessages = useMessageStore((state) => state.setThreadMessages)
  const agents = useAgentStore((state) => state.agents)
  const agentsLoading = useAgentStore((state) => state.loading)
  const refreshAgents = useAgentStore((state) => state.refreshAgents)
  const selectChannel = useChannelStore((state) => state.selectChannel)
  const { sendMessage } = useChatActions()
  const consumePending = usePendingPrompt((state) => state.consumePending)

  useSessionStream(threadId)

  useEffect(() => {
    if (!threadId) return
    setCurrentThreadId(threadId)
  }, [setCurrentThreadId, threadId])

  useEffect(() => {
    if (!threadId) return
    setCurrentThreadId(threadId)
    setReplyTo(undefined)
    setThreadReady(false)

    let active = true

    void Promise.all([loadThread(threadId), odysseyClient.listThreadMessages(threadId)])
      .then(([detail, persistedMessages]) => {
        if (!active) return
        selectChannel(detail.channel_id)
        setThreadMessages(threadId, persistedMessages)
        setThreadReady(true)
      })
      .catch((error) => {
        if (active) {
          toast.error(error instanceof Error ? error.message : 'Unable to load thread')
        }
      })

    return () => {
      active = false
    }
  }, [loadThread, selectChannel, setCurrentThreadId, setThreadMessages, threadId])

  useEffect(() => {
    if (!threadId || !threadReady) return
    const pending = consumePending(threadId)
    if (!pending) return
    void sendMessage({ threadId, text: pending }).catch((error) => {
      toast.error(error instanceof Error ? error.message : 'Unable to send message')
    })
  }, [consumePending, sendMessage, threadId, threadReady])

  const activeThread = useMemo(
    () => (threadId && currentThread?.id === threadId ? currentThread : undefined),
    [currentThread, threadId],
  )

  const messages = useMemo(() => (threadId ? threadMessages[threadId] ?? [] : []), [threadId, threadMessages])

  const lastMessageId = messages[messages.length - 1]?.id

  const isStreaming = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message.role === 'user') continue
      return message.status === 'streaming'
    }
    return false
  }, [messages])

  const mentionSuggestions = useMemo(
    () =>
      (activeThread?.members ?? []).map((member) => ({
        id: member.agent_id,
        label: member.display_name,
        detail: `${member.bundle_ref}${member.is_default ? ' • default' : ''}`,
      })),
    [activeThread?.members],
  )

  const rosterKeys = useMemo(
    () => new Set((activeThread?.members ?? []).map((member) => memberRosterKey(member))),
    [activeThread?.members],
  )

  const availableAgents = useMemo(
    () => agents.filter((agent) => !rosterKeys.has(installedAgentKey(agent))),
    [agents, rosterKeys],
  )

  const filteredAvailableAgents = useMemo(() => {
    const query = agentSearchQuery.trim().toLowerCase()
    if (!query) return availableAgents

    return availableAgents.filter((agent) => {
      const haystacks = [agent.display_name, agent.agent_id, agent.bundle_ref, agent.description ?? '', agent.model.name]
      return haystacks.some((value) => value.toLowerCase().includes(query))
    })
  }, [agentSearchQuery, availableAgents])

  const selectedAgents = useMemo(
    () => availableAgents.filter((agent) => selectedAgentKeys.includes(agent.key)),
    [availableAgents, selectedAgentKeys],
  )

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    if (!scrollRef.current) return
    scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior })
  }

  const syncScrollState = useCallback((nextValue: boolean) => {
    if (isAtBottomRef.current === nextValue) return
    isAtBottomRef.current = nextValue
    setIsAtBottom(nextValue)
  }, [])

  const handleReply = useCallback((message: ChatMessage) => {
    setReplyTo(buildReplyContext(message))
  }, [])

  const handleHistoryScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget
    syncScrollState(element.scrollHeight - element.scrollTop - element.clientHeight < 12)
  }, [syncScrollState])

  useEffect(() => {
    if (!scrollRef.current) return
    if (!isAtBottom && !isStreaming) return

    const frame = requestAnimationFrame(() => {
      scrollToBottom('auto')
    })

    return () => cancelAnimationFrame(frame)
  }, [isAtBottom, isStreaming, lastMessageId, messages.length, messages[messages.length - 1]?.content])

  useEffect(() => {
    if (!addAgentsOpen && !isParticipantsOpen) return
    void refreshAgents().catch(() => undefined)
  }, [addAgentsOpen, isParticipantsOpen, refreshAgents])

  useEffect(() => {
    if (addAgentsOpen) return
    setAgentSearchQuery('')
    setSelectedAgentKeys([])
  }, [addAgentsOpen])

  const handleSubmit = async (text: string) => {
    if (!threadId) return

    try {
      await sendMessage({
        threadId,
        text: buildPromptWithReply(replyTo, text),
        displayText: text,
        replyTo,
      })
      setReplyTo(undefined)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to send message')
    }
  }

  const toggleAgentSelection = (agentKey: string) => {
    setSelectedAgentKeys((current) =>
      current.includes(agentKey) ? current.filter((key) => key !== agentKey) : [...current, agentKey],
    )
  }

  const handleAddAgents = async () => {
    if (!threadId || selectedAgents.length === 0) return

    setAddingAgents(true)

    try {
      await addThreadMembers({
        thread_id: threadId,
        members: selectedAgents.map((agent) => ({
          bundle_ref: agent.bundle_ref,
          agent_id: agent.agent_id,
          display_name: agent.display_name,
        })),
      })
      toast.success(
        selectedAgents.length === 1
          ? `${selectedAgents[0].display_name} added to this thread`
          : `${selectedAgents.length} agents added to this thread`,
      )
      setAddAgentsOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to add agents to this thread')
    } finally {
      setAddingAgents(false)
    }
  }

  const insertAgentMention = (agentId: string) => {
    const textarea = document.querySelector('textarea')
    if (!(textarea instanceof HTMLTextAreaElement)) return

    const selectionStart = textarea.selectionStart ?? textarea.value.length
    const selectionEnd = textarea.selectionEnd ?? selectionStart
    const prefix = textarea.value.slice(0, selectionStart)
    const suffix = textarea.value.slice(selectionEnd)
    const needsLeadingSpace = prefix.length > 0 && !/\s$/.test(prefix)
    const mention = `${needsLeadingSpace ? ' ' : ''}@${agentId} `
    const nextValue = `${prefix}${mention}${suffix}`
    const nextCaret = prefix.length + mention.length

    textarea.focus()
    textarea.value = nextValue
    textarea.setSelectionRange(nextCaret, nextCaret)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  }

  const participantsPanel = (
    <div className="theme-sidebar-panel flex h-full w-full min-h-0 flex-col overflow-hidden p-[10px]">
      <div className="px-[6px] py-[8px]">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--theme-text-secondary)]">
            Agents
          </div>
          <div className="mt-2 text-base font-bold tracking-tight text-[var(--theme-text-primary)]">
            Participants
          </div>
          <div className="mt-1 text-xs leading-5 text-[var(--theme-text-secondary)]">
            Click a participant to insert `@agent_id`.
          </div>
        </div>
      </div>

      <div className="px-[6px] pb-2">
        <div className="text-[11px] text-[var(--theme-text-secondary)]">
          {(activeThread?.members?.length ?? 0)} participants in this thread
        </div>
      </div>

      <div className="no-scroll flex min-h-0 flex-1 flex-col overflow-y-auto pt-[10px]">
        <div className="flex flex-col gap-y-[8px]">
          {(activeThread?.members ?? []).map((member) => (
            <button
              key={member.id}
              type="button"
              onClick={() => insertAgentMention(member.agent_id)}
              className={`group relative flex min-h-[56px] w-full items-center gap-x-3 rounded-lg px-3 py-2 text-left transition-all duration-[200ms] ${
                member.is_default
                  ? 'bg-[var(--theme-sidebar-thread-selected)]'
                  : 'theme-sidebar-subtle hover:bg-[var(--theme-sidebar-subitem-hover)]'
              }`}
            >
              <div className="relative shrink-0">
                <AgentBrandIcon
                  className="h-9 w-9 rounded-xl"
                  imageClassName="p-2"
                  alt={`${member.display_name} icon`}
                />
              </div>

              <div className="min-w-0 flex-1">
                <div
                  className={`truncate text-sm ${
                    member.is_default
                      ? 'font-semibold text-[var(--theme-text-primary)] light:text-[var(--theme-accent-text)]'
                      : 'font-medium text-[var(--theme-text-primary)]'
                  }`}
                >
                  {member.display_name}
                </div>
                <div className="truncate text-xs text-[var(--theme-text-secondary)]">@{member.agent_id}</div>
              </div>

              {member.is_default ? (
                <div className="shrink-0 rounded-md bg-[var(--theme-badge-bg)] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--theme-badge-text)]">
                  Default
                </div>
              ) : (
                <div className="shrink-0 text-[11px] text-[var(--theme-text-secondary)] transition-opacity duration-200 opacity-0 group-hover:opacity-100">
                  @
                </div>
              )}
            </button>
          ))}
        </div>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setAddAgentsOpen(true)}
            disabled={!activeThread}
            className="relative flex h-[40px] w-full items-center rounded-lg border-none hover:bg-[var(--theme-sidebar-thread-selected)] disabled:opacity-50"
          >
            <div className="flex w-full items-center gap-x-2 pl-4">
              <div className="flex h-[24px] w-[24px] items-center justify-center rounded-lg bg-zinc-800 p-2 light:bg-[var(--theme-bg-chat-input)]">
                <Plus weight="bold" size={14} className="shrink-0 text-white light:text-[var(--theme-text-primary)]" />
              </div>

              <p className="text-left text-sm text-white light:text-[var(--theme-text-primary)]">
                <span className="font-semibold">Add Agent</span>
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="relative z-[2] flex h-full w-full md:my-[16px] md:ml-[2px] md:mr-[16px] md:h-[calc(100%-32px)]">
      <div className="relative h-full min-w-0 flex-1 overflow-hidden bg-zinc-900 transition-all duration-500 light:border light:border-[var(--theme-sidebar-border)] light:bg-[var(--theme-bg-primary)] md:rounded-[16px]">
        <ChannelModelPicker channelId={activeThread?.channel_id} className="absolute left-3 top-3 z-20 hidden md:block" />

        <div className="flex h-full min-h-0">
          <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="border-b border-white/8 px-4 py-4 pr-20 light:border-[var(--theme-sidebar-border)] md:hidden">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45 light:text-[var(--theme-text-secondary)]">
                  Agents
                </div>
                <div className="mt-2 truncate text-lg font-semibold text-white light:text-[var(--theme-text-primary)]">
                  {activeThread?.title ?? 'Conversation'}
                </div>
                <div className="mt-1 text-sm text-white/55 light:text-[var(--theme-text-secondary)]">
                  {(activeThread?.members?.length ?? 0)} participants available for `@`
                </div>
              </div>
            </div>

            <div
              id="chat-history"
              ref={scrollRef}
              onScroll={handleHistoryScroll}
              className="no-scroll markdown flex min-h-0 flex-1 flex-col items-center justify-start overflow-y-auto pb-[140px] pt-4 text-white/80 light:text-[var(--theme-text-primary)] md:pb-[120px] md:pt-6"
            >
              <div className="w-full max-w-[750px] px-0 md:px-6">
                {messages.map((message) => (
                  <MessageItem
                    key={message.id}
                    message={message}
                    isLast={message.id === lastMessageId}
                    onReply={handleReply}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {isParticipantsOpen ? (
          <div className="pointer-events-none absolute inset-0 z-20 hidden md:block">
            <button
              type="button"
              onClick={() => setIsParticipantsOpen(false)}
              className="pointer-events-auto absolute inset-0 bg-black/20"
              aria-label="Close participants panel"
            />
            <div className="pointer-events-auto absolute inset-y-0 right-0 h-full w-[286px] px-3 py-3">
              {participantsPanel}
            </div>
          </div>
        ) : null}

        {isParticipantsOpen ? (
          <div className="absolute inset-0 z-20 md:hidden">
            <button
              type="button"
              onClick={() => setIsParticipantsOpen(false)}
              className="absolute inset-0 bg-black/20"
              aria-label="Close participants panel"
            />
            <div className="absolute inset-y-0 right-0 h-full w-[80vw] max-w-[18.5rem] px-4 py-4">
              {participantsPanel}
            </div>
          </div>
        ) : null}

        {!isAtBottom ? (
          <div className={`absolute bottom-40 right-10 z-50 animate-pulse ${isParticipantsOpen ? 'md:right-[306px]' : 'md:right-10'}`}>
            <div className="flex flex-col items-center">
              <button
                type="button"
                className="rounded-full border border-white/10 bg-white/10 p-1 hover:bg-white/20 hover:text-white light:border-[var(--theme-sidebar-border)] light:bg-[var(--theme-bg-chat-input)]"
                onClick={() => scrollToBottom(isStreaming ? 'auto' : 'smooth')}
                aria-label="Scroll to bottom"
              >
                <ArrowDown weight="bold" className="h-5 w-5 text-white/60 light:text-[var(--theme-text-secondary)]" />
              </button>
            </div>
          </div>
        ) : null}

        <ChatInput
          className={isParticipantsOpen ? 'md:z-30' : undefined}
          onSubmit={(text) => void handleSubmit(text)}
          disabled={!activeThread}
          isStreaming={isStreaming}
          leadingActions={
            <button
              type="button"
              onClick={() => setIsParticipantsOpen((current) => !current)}
              className={`group relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-none ${
                isParticipantsOpen
                  ? 'bg-zinc-700 light:bg-[var(--theme-action-menu-item-hover)]'
                  : 'hover:bg-zinc-700 light:hover:bg-[var(--theme-action-menu-item-hover)]'
              }`}
              aria-label={isParticipantsOpen ? 'Collapse participants panel' : 'Open participants panel'}
            >
              <UsersThree
                size={16}
                className="pointer-events-none shrink-0 text-zinc-300 group-hover:text-white light:text-[var(--theme-text-secondary)] light:group-hover:text-[var(--theme-text-primary)]"
                weight={isParticipantsOpen ? 'fill' : 'regular'}
              />
            </button>
          }
          mentionSuggestions={mentionSuggestions}
          placeholder="Send a message"
          replyTo={replyTo}
          onClearReply={() => setReplyTo(undefined)}
        />

        <Dialog open={addAgentsOpen} onOpenChange={setAddAgentsOpen}>
          <DialogContent className="w-[min(92vw,44rem)]">
            <DialogHeader>
              <DialogTitle>Add agents to this thread</DialogTitle>
              <DialogDescription>
                Added agents become part of the thread roster and can be invoked directly with `@agent_id`.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="relative">
                <MagnifyingGlass
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-discord-text-muted"
                />
                <Input
                  value={agentSearchQuery}
                  onChange={(event) => setAgentSearchQuery(event.currentTarget.value)}
                  placeholder="Search installed agents"
                  className="pl-10"
                />
              </div>

              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {filteredAvailableAgents.map((agent) => {
                  const selected = selectedAgentKeys.includes(agent.key)
                  return (
                    <button
                      key={agent.key}
                      type="button"
                      onClick={() => toggleAgentSelection(agent.key)}
                      className={`flex w-full items-start gap-3 rounded-lg px-4 py-3 text-left transition-colors ${
                        selected
                          ? 'bg-[var(--theme-sidebar-thread-selected)]'
                          : 'theme-sidebar-subtle hover:bg-[var(--theme-sidebar-subitem-hover)]'
                      }`}
                    >
                      <AgentBrandIcon
                        className="h-10 w-10 rounded-xl shrink-0"
                        imageClassName="p-2"
                        alt={`${agent.display_name} icon`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-discord-text">{agent.display_name}</span>
                          <span className="text-xs text-discord-text-muted">@{agent.agent_id}</span>
                        </div>
                        <div className="mt-1 truncate text-xs text-discord-text-muted">{agent.bundle_ref}</div>
                        <div className="mt-1 text-xs leading-5 text-discord-text-muted">
                          {agent.description ?? `${agent.model.provider}/${agent.model.name}`}
                        </div>
                      </div>
                      <span
                        className={`mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full border ${
                          selected
                            ? 'border-primary/40 bg-primary/20 text-primary'
                            : 'border-discord-border text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Check size={14} weight="bold" />
                      </span>
                    </button>
                  )
                })}

                {!agentsLoading && filteredAvailableAgents.length === 0 ? (
                  <div className="rounded-[20px] border border-dashed border-discord-border px-4 py-8 text-center text-sm text-discord-text-muted">
                    {availableAgents.length === 0
                      ? 'Every installed agent is already part of this thread.'
                      : 'No installed agents match this search.'}
                  </div>
                ) : null}

                {agentsLoading ? (
                  <div className="rounded-[20px] border border-discord-border px-4 py-8 text-center text-sm text-discord-text-muted">
                    Loading installed agents…
                  </div>
                ) : null}
              </div>

              {selectedAgents.length > 0 ? (
                <div className="rounded-[20px] border border-discord-border bg-[var(--theme-home-bg-card)] px-4 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-discord-text-muted">
                    Selected
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selectedAgents.map((agent) => (
                      <div
                        key={agent.key}
                        className="inline-flex items-center gap-2 rounded-full bg-[var(--theme-home-button-secondary)] px-3 py-1.5 text-xs text-[var(--theme-home-button-secondary-text)]"
                      >
                        <At size={12} weight="bold" />
                        <span>{agent.agent_id}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddAgentsOpen(false)} disabled={addingAgents}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void handleAddAgents()}
                disabled={addingAgents || selectedAgents.length === 0}
              >
                {addingAgents ? 'Adding…' : selectedAgents.length > 1 ? 'Add agents' : 'Add agent'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
