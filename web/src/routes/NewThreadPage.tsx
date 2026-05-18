import { ArrowRight, Check, Stack } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { AgentBrandIcon } from '@app/components/AgentBrandIcon'
import { Button } from '@app/components/ui'
import { threadPath } from '@/constants/routes'
import { cn } from '@/lib/utils'
import { useAgentStore } from '@/stores/agent-store'
import { useChannelStore } from '@/stores/channel-store'
import { usePendingPrompt } from '@/stores/pending-prompt'
import { useThreadStore } from '@/stores/thread-store'
import type { InstalledAgentSummary } from '@/types/odyssey'

type NewThreadLocationState = {
  workspaceId?: string
  title?: string
  initialPrompt?: string
}

export default function NewThreadPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [selectedAgentKey, setSelectedAgentKey] = useState<string>()
  const seededSelectionRef = useRef(false)

  const agents = useAgentStore((state) => state.agents)
  const refreshAgents = useAgentStore((state) => state.refreshAgents)
  const agentError = useAgentStore((state) => state.error)
  const agentsLoading = useAgentStore((state) => state.loading)

  const channels = useChannelStore((state) => state.channels)
  const selectedChannelId = useChannelStore((state) => state.selectedChannelId)
  const selectChannel = useChannelStore((state) => state.selectChannel)
  const refreshChannels = useChannelStore((state) => state.refreshChannels)

  const createThread = useThreadStore((state) => state.createThread)
  const setPending = usePendingPrompt((state) => state.setPending)
  const state = (location.state ?? {}) as NewThreadLocationState

  useEffect(() => {
    void refreshChannels().catch(() => undefined)
    void refreshAgents().catch(() => undefined)
  }, [refreshAgents, refreshChannels])

  useEffect(() => {
    if (state.workspaceId) {
      selectChannel(state.workspaceId)
    }
  }, [selectChannel, state.workspaceId])

  const selectedWorkspace = useMemo(
    () => channels.find((channel) => channel.id === selectedChannelId),
    [channels, selectedChannelId],
  )

  const workspaceDefaultAgentKey = useMemo(() => {
    if (!selectedWorkspace?.default_agent_bundle_ref || !selectedWorkspace.default_agent_id) {
      return undefined
    }

    return agents.find(
      (agent) =>
        agent.bundle_ref === selectedWorkspace.default_agent_bundle_ref &&
        agent.agent_id === selectedWorkspace.default_agent_id,
    )?.key
  }, [agents, selectedWorkspace])

  const groupedAgents = useMemo(() => {
    const groups = new Map<string, InstalledAgentSummary[]>()
    for (const agent of agents) {
      const key = `${agent.bundle_namespace}/${agent.bundle_id}@${agent.bundle_version}`
      groups.set(key, [...(groups.get(key) ?? []), agent])
    }
    return Array.from(groups.entries())
  }, [agents])

  const selectedAgent = useMemo(
    () => agents.find((agent) => agent.key === selectedAgentKey),
    [agents, selectedAgentKey],
  )

  useEffect(() => {
    if (seededSelectionRef.current || agentsLoading || !selectedChannelId) return

    const preferredAgentKey = workspaceDefaultAgentKey ?? agents[0]?.key
    if (preferredAgentKey) {
      setSelectedAgentKey(preferredAgentKey)
    }

    seededSelectionRef.current = true
  }, [agents, agentsLoading, selectedChannelId, workspaceDefaultAgentKey])

  const handleCreate = async () => {
    if (!selectedChannelId) {
      toast.error('Choose a workspace first.')
      return
    }
    if (!selectedAgent) {
      toast.error('Choose an agent.')
      return
    }

    try {
      const thread = await createThread({
        channel_id: selectedChannelId,
        title: state.title?.trim() || undefined,
        members: [
          {
            bundle_ref: selectedAgent.bundle_ref,
            agent_id: selectedAgent.agent_id,
            display_name: selectedAgent.display_name,
          },
        ],
        default_member_key: selectedAgent.key,
      })

      const pending = state.initialPrompt?.trim()
      if (pending) setPending(thread.id, pending)
      navigate(threadPath(thread.id))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to create thread')
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden transition-all duration-500 md:my-[16px] md:ml-[2px] md:mr-[16px] md:rounded-[16px]">
      <div className="h-full overflow-y-auto bg-zinc-900 px-4 py-4 light:bg-[var(--theme-bg-primary)] md:px-6 md:py-6">
        <div className="mx-auto w-full max-w-4xl">
          <div className="theme-sidebar-panel overflow-hidden p-[10px]">
            <div className="theme-sidebar-subtle rounded-[14px] px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-2 rounded-full bg-[var(--theme-sidebar-footer-icon)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-discord-text-muted">
                    <Stack size={13} weight="bold" />
                    New thread
                  </div>
                  <h1 className="mt-4 text-xl font-semibold tracking-tight text-discord-text md:text-2xl">
                    Choose an agent
                  </h1>
                  <p className="mt-2 text-sm leading-6 text-discord-text-muted">
                    Start this thread in {selectedWorkspace?.name ?? 'the selected workspace'} with one agent.
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--theme-sidebar-footer-icon)] px-3 py-2 text-sm font-medium text-discord-text">
                  {selectedWorkspace?.name ?? 'No workspace'}
                </div>
              </div>
            </div>

            {state.initialPrompt?.trim() ? (
              <div className="mt-3 rounded-[14px] border border-[var(--theme-sidebar-border)] bg-[var(--theme-bg-secondary)] px-4 py-3 text-sm text-discord-text-muted">
                The opening prompt is ready and will be sent after the thread is created.
              </div>
            ) : null}

            <div className="mt-3 space-y-3">
              {!agentsLoading ? (
                groupedAgents.map(([bundleRef, bundleAgents]) => (
                  <div key={bundleRef} className="theme-sidebar-subtle rounded-[14px] p-3">
                    <div className="px-2 pb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-discord-text-muted">
                      {bundleRef}
                    </div>

                    <div className="space-y-2">
                      {bundleAgents.map((agent) => {
                        const selected = agent.key === selectedAgentKey
                        const isWorkspaceDefault = agent.key === workspaceDefaultAgentKey

                        return (
                          <button
                            key={agent.key}
                            type="button"
                            onClick={() => setSelectedAgentKey(agent.key)}
                            className={cn(
                              'flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-all duration-200',
                              selected
                                ? 'border-transparent bg-[var(--theme-sidebar-thread-selected)]'
                                : 'border-transparent hover:bg-[var(--theme-sidebar-subitem-hover)]',
                            )}
                          >
                            <AgentBrandIcon
                              className="h-10 w-10 rounded-xl"
                              imageClassName="p-2"
                              alt={`${agent.display_name} icon`}
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <div className="truncate text-sm font-semibold text-discord-text">
                                  {agent.display_name}
                                </div>
                                {isWorkspaceDefault ? (
                                  <span className="rounded-full bg-[var(--theme-sidebar-footer-icon)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-discord-text-muted">
                                    workspace default
                                  </span>
                                ) : null}
                              </div>
                              <div className="truncate text-xs text-discord-text-muted">@{agent.agent_id}</div>
                              <div className="mt-1 truncate text-xs text-discord-text-muted">
                                {agent.description ?? `${agent.model.provider}/${agent.model.name}`}
                              </div>
                            </div>

                            <div
                              className={cn(
                                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors',
                                selected
                                  ? 'border-transparent bg-[var(--theme-sidebar-footer-icon)] text-discord-text'
                                  : 'border-discord-border text-transparent',
                              )}
                            >
                              <Check size={12} weight="bold" />
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="theme-sidebar-subtle rounded-[14px] px-4 py-5 text-sm text-discord-text-muted">
                  Loading installed agents…
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 px-1 pt-4 light:border-[var(--theme-sidebar-border)]">
              <div className="text-sm text-discord-text-muted">
                {selectedAgent ? (
                  <>Selected: <span className="font-semibold text-discord-text">{selectedAgent.display_name}</span></>
                ) : (
                  'Choose one agent to continue.'
                )}
              </div>

              <Button
                onClick={() => void handleCreate()}
                className="min-w-[170px] justify-between rounded-[14px] px-4 py-5 text-base"
              >
                <span>Create thread</span>
                <ArrowRight size={16} weight="bold" />
              </Button>
            </div>

            {agentError ? <p className="px-1 pt-3 text-xs text-red-400">{agentError}</p> : null}
          </div>
        </div>
      </div>
    </div>
  )
}
