import {
  CircleNotch,
  DotsSixVertical,
  DotsThree,
  GearSix,
  MagnifyingGlass,
  Plus,
  Trash,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
} from '@app/components/ui'
import { SidebarFooter } from '@app/components/SidebarFooter'
import { ODYSSEY_LOGO_URL } from '@/constants/assets'
import { route, threadPath } from '@/constants/routes'
import { useAgentStore } from '@/stores/agent-store'
import { useChannelStore } from '@/stores/channel-store'
import { useThreadStore } from '@/stores/thread-store'
import type { ThreadSummary } from '@/types/odyssey'

type SidebarProps = {
  onNavigate?: () => void
}

const THREAD_CALLOUT_DETAIL_WIDTH = 26

function SearchResults({
  query,
  workspaces,
  threads,
  onWorkspaceSelect,
  onThreadSelect,
}: {
  query: string
  workspaces: Array<{ id: string; name: string }>
  threads: Array<{ id: string; title: string; workspaceId: string; workspaceName: string }>
  onWorkspaceSelect: (workspaceId: string) => void
  onThreadSelect: (workspaceId: string, threadId: string) => void
}) {
  if (query.trim().length < 3) return null

  if (workspaces.length === 0 && threads.length === 0) {
    return (
      <div className="absolute right-0 top-[calc(100%+10px)] z-10 flex h-auto max-h-[320px] w-full flex-col overflow-y-auto rounded-lg bg-[var(--theme-modal-border)] p-[16px] light:border-2 light:border-[var(--theme-modal-border)] light:bg-[var(--theme-bg-primary)]">
        <div className="flex h-[200px] flex-col items-center justify-center gap-y-[8px]">
          <p className="text-center text-xs font-semibold text-[var(--theme-text-secondary)]">
            No results found for
            <br />
            <span className="text-sm font-semibold text-[var(--theme-text-primary)]">&quot;{query.trim()}&quot;</span>
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="absolute right-0 top-[calc(100%+10px)] z-10 flex h-auto max-h-[320px] w-full flex-col gap-y-[24px] overflow-y-auto rounded-lg bg-[var(--theme-modal-border)] p-[16px] light:border-2 light:border-[var(--theme-modal-border)] light:bg-[var(--theme-bg-primary)]">
      {workspaces.length > 0 ? (
        <div className="flex flex-col gap-y-[8px]">
          <p className="px-[4px] text-xs font-semibold uppercase text-[var(--theme-text-secondary)]">Workspaces</p>
          <div className="flex flex-col gap-y-[6px]">
            {workspaces.map((workspace) => (
              <button
                key={workspace.id}
                type="button"
                onClick={() => onWorkspaceSelect(workspace.id)}
                className="rounded-sm px-[8px] py-[6px] text-left transition-all duration-300 hover:bg-[var(--theme-action-menu-item-hover)]"
              >
                <p className="truncate text-sm text-[var(--theme-text-primary)]">{workspace.name}</p>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {threads.length > 0 ? (
        <div className="flex flex-col gap-y-[8px]">
          <p className="px-[4px] text-xs font-semibold uppercase text-[var(--theme-text-secondary)]">Threads</p>
          <div className="flex flex-col gap-y-[6px]">
            {threads.map((thread) => (
              <button
                key={thread.id}
                type="button"
                onClick={() => onThreadSelect(thread.workspaceId, thread.id)}
                className="rounded-sm px-[8px] py-[6px] text-left transition-all duration-300 hover:bg-[var(--theme-action-menu-item-hover)]"
              >
                <p className="truncate text-sm text-[var(--theme-text-primary)]">
                  {thread.title}
                  <span className="ml-[4px] text-xs text-[var(--theme-text-secondary)]">| {thread.workspaceName}</span>
                </p>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ThreadItem({
  idx,
  activeIdx,
  isActive,
  label,
  hasNext,
  onOpen,
  onDelete,
  muted,
}: {
  idx: number
  activeIdx: number
  isActive: boolean
  label: string
  hasNext: boolean
  onOpen: () => void
  onDelete?: () => void
  muted?: boolean
}) {
  return (
    <div className="relative flex h-[38px] w-full items-center rounded-lg border-none" role="listitem">
      <div
        style={{ width: THREAD_CALLOUT_DETAIL_WIDTH / 2 }}
        className={`absolute left-3 top-0 h-[50%] rounded-bl-lg ${
          isActive
            ? 'z-[2] border-b-2 border-l-2 border-white light:border-[var(--theme-accent-border)]'
            : 'z-[1] border-b border-l border-zinc-500 light:border-[var(--theme-sidebar-border)]'
        }`}
      />
      {hasNext ? (
        <div
          style={{ width: THREAD_CALLOUT_DETAIL_WIDTH / 2 }}
          className={`absolute left-3 top-0 h-full ${
            idx <= activeIdx && !isActive
              ? 'z-[2] border-l-2 border-white light:border-[var(--theme-accent-border)]'
              : 'z-[1] border-l border-zinc-500 light:border-[var(--theme-sidebar-border)]'
          }`}
        />
      ) : null}

      <div style={{ width: THREAD_CALLOUT_DETAIL_WIDTH + 8 }} className="h-full" />

      <div
        className={`group relative flex w-full items-center justify-between rounded-[4px] pr-2 ${
          isActive
            ? 'bg-[var(--theme-sidebar-thread-selected)]'
            : 'hover:bg-[var(--theme-sidebar-subitem-hover)]'
        }`}
      >
        <button type="button" onClick={onOpen} className="w-full overflow-hidden py-1 pl-2 text-left">
          <p
            className={`max-w-[150px] truncate text-left text-sm ${
              isActive
                ? 'font-semibold text-[var(--theme-text-primary)] light:text-[var(--theme-accent-text)]'
                : muted
                  ? 'font-medium text-[var(--theme-text-secondary)]'
                  : 'font-medium text-[var(--theme-text-primary)]'
            }`}
          >
            {label}
          </p>
        </button>

        {onDelete ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="invisible flex w-fit items-center gap-x-1 border-none group-hover:visible"
                aria-label={`Thread options for ${label}`}
              >
                <DotsThree className="text-slate-300 hover:text-white light:text-[var(--theme-text-secondary)] light:hover:text-[var(--theme-text-primary)]" size={25} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="rounded-lg bg-zinc-900 p-1 light:bg-[var(--theme-popup-menu-bg)]"
            >
              <DropdownMenuItem
                onSelect={onDelete}
                className="flex items-center gap-x-2 rounded-md p-2 text-sm text-slate-300 hover:bg-red-500/20 hover:text-red-100 light:text-[var(--theme-text-primary)]"
              >
                <Trash size={18} />
                Delete Thread
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  )
}

function WorkspaceThreads({
  workspaceId,
  isHomeActive,
  threads,
  currentThreadId,
  creating,
  onOpenHome,
  onOpenThread,
  onDeleteThread,
  onCreateThread,
}: {
  workspaceId: string
  isHomeActive: boolean
  threads: ThreadSummary[]
  currentThreadId?: string
  creating: boolean
  onOpenHome: () => void
  onOpenThread: (threadId: string) => void
  onDeleteThread: (threadId: string) => void
  onCreateThread: () => void
}) {
  const currentThreadIndex = threads.findIndex((thread) => thread.id === currentThreadId)
  const activeThreadIdx = isHomeActive ? 0 : currentThreadIndex >= 0 ? currentThreadIndex + 1 : -1

  return (
    <div className="flex flex-col" role="list" aria-label={`Threads for ${workspaceId}`}>
      <ThreadItem idx={0} activeIdx={activeThreadIdx} isActive={isHomeActive} label="default" hasNext={threads.length > 0} onOpen={onOpenHome} />

      {threads.map((thread, index) => (
        <ThreadItem
          key={thread.id}
          idx={index + 1}
          activeIdx={activeThreadIdx}
          isActive={!isHomeActive && currentThreadId === thread.id}
          label={thread.title}
          hasNext={index !== threads.length - 1}
          onOpen={() => onOpenThread(thread.id)}
          onDelete={() => onDeleteThread(thread.id)}
        />
      ))}

      <button
        type="button"
        onClick={onCreateThread}
        className="relative flex h-[40px] w-full items-center rounded-lg border-none hover:bg-[var(--theme-sidebar-thread-selected)]"
      >
        <div className="flex w-full items-center gap-x-2 pl-4">
          <div className="flex h-[24px] w-[24px] items-center justify-center rounded-lg bg-zinc-800 p-2 light:bg-[var(--theme-bg-chat-input)]">
            {creating ? (
              <CircleNotch weight="bold" size={14} className="shrink-0 animate-spin text-white light:text-[var(--theme-text-primary)]" />
            ) : (
              <Plus weight="bold" size={14} className="shrink-0 text-white light:text-[var(--theme-text-primary)]" />
            )}
          </div>

          <p className="text-left text-sm text-white light:text-[var(--theme-text-primary)]">
            {creating ? 'Starting Thread...' : <span className="font-semibold">New Thread</span>}
          </p>
        </div>
      </button>
    </div>
  )
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const navigate = useNavigate()
  const location = useLocation()

  const [query, setQuery] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [workspaceName, setWorkspaceName] = useState('')
  const [creatingThreadWorkspaceId, setCreatingThreadWorkspaceId] = useState<string>()

  const channels = useChannelStore((state) => state.channels)
  const selectedChannelId = useChannelStore((state) => state.selectedChannelId)
  const selectChannel = useChannelStore((state) => state.selectChannel)
  const refreshChannels = useChannelStore((state) => state.refreshChannels)
  const createChannel = useChannelStore((state) => state.createChannel)
  const deleteChannel = useChannelStore((state) => state.deleteChannel)

  const agents = useAgentStore((state) => state.agents)
  const refreshAgents = useAgentStore((state) => state.refreshAgents)

  const threadsByChannel = useThreadStore((state) => state.threadsByChannel)
  const currentThreadId = useThreadStore((state) => state.currentThreadId)
  const refreshThreads = useThreadStore((state) => state.refreshThreads)
  const deleteThread = useThreadStore((state) => state.deleteThread)
  const clearChannel = useThreadStore((state) => state.clearChannel)

  useEffect(() => {
    void refreshChannels()
      .then(async () => {
        const state = useChannelStore.getState()
        await Promise.all(
          state.channels.map((workspace) =>
            refreshThreads(workspace.id).catch(() => undefined),
          ),
        )
      })
      .catch(() => undefined)

    void refreshAgents().catch(() => undefined)
  }, [refreshAgents, refreshChannels, refreshThreads])

  const normalizedQuery = query.trim().toLowerCase()
  const activeWorkspaceId = selectedChannelId ?? channels[0]?.id

  const workspaceResults = useMemo(() => {
    if (normalizedQuery.length < 3) return []
    return channels
      .filter((workspace) => workspace.name.toLowerCase().includes(normalizedQuery))
      .slice(0, 5)
      .map((workspace) => ({ id: workspace.id, name: workspace.name }))
  }, [channels, normalizedQuery])

  const threadResults = useMemo(() => {
    if (normalizedQuery.length < 3) return []
    return channels.flatMap((workspace) =>
      (threadsByChannel[workspace.id] ?? [])
        .filter((thread) => thread.title.toLowerCase().includes(normalizedQuery))
        .slice(0, 6)
        .map((thread) => ({
          id: thread.id,
          title: thread.title,
          workspaceId: workspace.id,
          workspaceName: workspace.name,
        })),
    )
  }, [channels, normalizedQuery, threadsByChannel])

  const handleCreateWorkspace = async () => {
    const name = workspaceName.trim()
    if (!name) return

    try {
      const workspace = await createChannel(name)
      setWorkspaceName('')
      setCreateOpen(false)
      await refreshThreads(workspace.id)
      navigate(route.home)
      onNavigate?.()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to create workspace')
    }
  }

  const handleSelectWorkspace = async (workspaceId: string) => {
    setQuery('')
    selectChannel(workspaceId)
    try {
      await refreshThreads(workspaceId)
    } catch {
      // keep navigation responsive
    }
    navigate(route.home)
    onNavigate?.()
  }

  const handleDeleteWorkspace = async (workspaceId: string, name: string) => {
    const shouldDelete = window.confirm(`Delete ${name}? This removes the workspace and all of its threads from Oddyssey history.`)
    if (!shouldDelete) return

    try {
      clearChannel(workspaceId)
      await deleteChannel(workspaceId)
      navigate(route.home)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to delete workspace')
    }
  }

  const handleDeleteThread = async (threadId: string, workspaceId: string) => {
    const shouldDelete = window.confirm('Delete this thread from Oddyssey history?')
    if (!shouldDelete) return

    try {
      await deleteThread(threadId, workspaceId)
      if (currentThreadId === threadId) navigate(route.home)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to delete thread')
    }
  }

  const handleCreateThread = async (workspaceId: string) => {
    setCreatingThreadWorkspaceId(workspaceId)

    if (agents.length === 0) {
      await refreshAgents().catch(() => undefined)
    }

    if (useAgentStore.getState().agents.length === 0) {
      toast.error('No installed agents are available.')
      setCreatingThreadWorkspaceId(undefined)
      return
    }

    selectChannel(workspaceId)
    navigate(route.threadsNew, { state: { workspaceId } })
    onNavigate?.()
    setCreatingThreadWorkspaceId(undefined)
  }

  const handleOpenThread = (workspaceId: string, threadId: string) => {
    setQuery('')
    selectChannel(workspaceId)
    navigate(threadPath(threadId))
    onNavigate?.()
  }

  return (
    <>
      <div className="relative h-full transition-all duration-500">
        <div className="flex h-full flex-col overflow-hidden px-4 py-4">
          <div className="theme-sidebar-panel relative flex min-h-0 flex-1 flex-col overflow-hidden p-[10px]">
            <div className="flex shrink-0 items-center px-[6px] py-[8px]">
              <Link to={route.home} aria-label="Home" onClick={() => onNavigate?.()} className="flex items-center gap-2">
                <img src={ODYSSEY_LOGO_URL} alt="Logo" className="rounded max-h-[24px] object-contain transition-opacity duration-500" />
                <span className="text-base font-bold tracking-tight text-[var(--theme-text-primary)]">Oddyssey</span>
              </Link>
            </div>

            <div className="flex min-h-0 min-w-[235px] flex-grow flex-col">
              <div className="no-scroll relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto pt-[10px]">
                <div className="flex flex-col gap-y-[14px] pb-[76px]">
                  <div className="relative">
                    <div className="flex h-[32px] w-full items-center gap-x-[5px]">
                      <div className="relative flex h-full w-full">
                        <input
                          type="search"
                          value={query}
                          placeholder="Search"
                          onChange={(event) => setQuery(event.currentTarget.value)}
                          onFocus={(event) => event.currentTarget.select()}
                          className="h-full w-full rounded-lg border-none bg-[var(--theme-sidebar-item-default)] pl-9 pr-1 text-sm text-[var(--theme-text-primary)] outline-none placeholder:font-semibold placeholder:text-white/50 focus:pl-4 light:placeholder:text-[var(--theme-settings-input-placeholder)]"
                        />
                        {!normalizedQuery ? (
                          <MagnifyingGlass
                            size={14}
                            weight="bold"
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-settings-input-placeholder)]"
                          />
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => setCreateOpen(true)}
                        className="flex items-center justify-center rounded-lg border-none bg-white p-[8px] transition-all duration-300 hover:bg-white/80 light:bg-[var(--theme-sidebar-footer-icon)] light:hover:bg-[var(--theme-sidebar-footer-icon-hover)]"
                        aria-label="New workspace"
                      >
                        <Plus size={16} weight="bold" className="text-black light:text-[var(--theme-text-primary)]" />
                      </button>
                    </div>

                    <SearchResults
                      query={query}
                      workspaces={workspaceResults}
                      threads={threadResults}
                      onWorkspaceSelect={(workspaceId) => {
                        void handleSelectWorkspace(workspaceId)
                      }}
                      onThreadSelect={handleOpenThread}
                    />
                  </div>

                  <div className="flex flex-col gap-y-2" role="list" aria-label="Workspaces">
                    {channels.map((workspace) => {
                      const isActive = workspace.id === activeWorkspaceId
                      const isHomeActive = isActive && location.pathname === route.home
                      const threads = threadsByChannel[workspace.id] ?? []

                      return (
                        <div key={workspace.id} className="group flex w-full flex-col" role="listitem">
                          <div className="flex items-center justify-between gap-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                void handleSelectWorkspace(workspace.id)
                              }}
                              className={`flex w-[75%] flex-grow items-center justify-start gap-x-2 rounded-[4px] bg-[var(--theme-sidebar-item-default)] py-[6px] pl-[4px] pr-[6px] text-white transition-all duration-[200ms] ${
                                isActive
                                  ? 'font-bold light:bg-[var(--theme-sidebar-thread-selected)]'
                                  : 'hover:bg-[var(--theme-sidebar-subitem-hover)]'
                              }`}
                            >
                              <div className="mr-[3px] cursor-grab">
                                <DotsSixVertical
                                  size={20}
                                  weight="bold"
                                  className={isActive ? 'text-white light:text-[var(--theme-accent-border)]' : undefined}
                                />
                              </div>
                              <div className="flex flex-grow items-center space-x-2 overflow-hidden">
                                <div className="w-[130px] overflow-hidden">
                                  <p
                                    className={`w-full truncate whitespace-nowrap text-[14px] leading-loose ${
                                      isActive
                                        ? 'font-bold text-white light:text-[var(--theme-accent-text)]'
                                        : 'font-medium text-[var(--theme-text-primary)]'
                                    }`}
                                  >
                                    {workspace.name}
                                  </p>
                                </div>
                              </div>
                            </button>

                            <div className={`flex items-center gap-x-[2px] transition-opacity duration-200 ${isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                              <button
                                type="button"
                                onClick={() => {
                                  selectChannel(workspace.id)
                                  navigate(route.settings.general)
                                }}
                                className={`rounded-md p-[2px] ${
                                  isActive
                                    ? 'hover:bg-zinc-500 light:hover:bg-[var(--theme-sidebar-thread-selected)]'
                                    : 'hover:bg-zinc-500 light:hover:bg-[var(--theme-sidebar-subitem-hover)]'
                                }`}
                                aria-label="Workspace settings"
                              >
                                <GearSix
                                  size={20}
                                  className={`${
                                    isActive
                                      ? 'text-zinc-400 hover:text-white light:text-[var(--theme-accent-border)]'
                                      : 'text-zinc-400 hover:text-white light:text-[var(--theme-text-secondary)]'
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteWorkspace(workspace.id, workspace.name)}
                                className={`rounded-md p-[2px] ${
                                  isActive
                                    ? 'hover:bg-zinc-500 light:hover:bg-[var(--theme-sidebar-thread-selected)]'
                                    : 'hover:bg-zinc-500 light:hover:bg-[var(--theme-sidebar-subitem-hover)]'
                                }`}
                                aria-label={`Delete ${workspace.name}`}
                              >
                                <Trash
                                  size={18}
                                  className={`${
                                    isActive
                                      ? 'text-zinc-400 hover:text-white light:text-[var(--theme-accent-border)]'
                                      : 'text-zinc-400 hover:text-white light:text-[var(--theme-text-secondary)]'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          {isActive ? (
                            <WorkspaceThreads
                              workspaceId={workspace.id}
                              isHomeActive={isHomeActive}
                              threads={threads}
                              currentThreadId={currentThreadId}
                              creating={creatingThreadWorkspaceId === workspace.id}
                              onOpenHome={() => {
                                navigate(route.home)
                                onNavigate?.()
                              }}
                              onOpenThread={(threadId) => handleOpenThread(workspace.id, threadId)}
                              onDeleteThread={(threadId) => {
                                void handleDeleteThread(threadId, workspace.id)
                              }}
                              onCreateThread={() => {
                                void handleCreateThread(workspace.id)
                              }}
                            />
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
              <div className="absolute bottom-0 left-0 right-0 z-10 rounded-b-[16px] bg-[var(--theme-bg-sidebar)] pb-3 pt-4">
                <SidebarFooter onNavigate={onNavigate} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create workspace</DialogTitle>
            <DialogDescription>Add a new Oddyssey workspace to the left rail.</DialogDescription>
          </DialogHeader>
          <Input
            value={workspaceName}
            onChange={(event) => setWorkspaceName(event.currentTarget.value)}
            placeholder="Workspace name"
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleCreateWorkspace()}>Create workspace</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
