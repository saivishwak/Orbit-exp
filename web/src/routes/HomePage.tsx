import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { ChatInput } from '@app/components/ChatInput'
import { HomeQuickActions } from '@app/components/HomeQuickActions'
import { HomeSuggestedMessages } from '@app/components/HomeSuggestedMessages'
import { ChannelModelPicker } from '@app/components/llm/ChannelModelPicker'
import { route } from '@/constants/routes'
import { useAgentStore } from '@/stores/agent-store'
import { useChannelStore } from '@/stores/channel-store'
import { useThreadStore } from '@/stores/thread-store'

const starterMessages = [
  'Summarize the current workspace and identify the next actions.',
  'Review the latest runtime activity and surface the key changes.',
  'Plan the next Oddyssey milestone with concrete implementation steps.',
  'Compare the installed agents and pick the best one for this task.',
]

const normalizeTitle = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 72) || undefined

export default function HomePage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)

  const agents = useAgentStore((state) => state.agents)
  const refreshAgents = useAgentStore((state) => state.refreshAgents)

  const channels = useChannelStore((state) => state.channels)
  const selectedChannelId = useChannelStore((state) => state.selectedChannelId)
  const refreshChannels = useChannelStore((state) => state.refreshChannels)
  const createChannel = useChannelStore((state) => state.createChannel)
  const selectChannel = useChannelStore((state) => state.selectChannel)

  const refreshThreads = useThreadStore((state) => state.refreshThreads)

  useEffect(() => {
    void refreshChannels()
      .then(() => {
        const workspaceId = useChannelStore.getState().selectedChannelId
        if (workspaceId) return refreshThreads(workspaceId)
        return undefined
      })
      .catch(() => undefined)

    void refreshAgents().catch(() => undefined)
  }, [refreshAgents, refreshChannels, refreshThreads])

  const currentWorkspace = useMemo(
    () => channels.find((channel) => channel.id === selectedChannelId) ?? channels[0],
    [channels, selectedChannelId],
  )

  const ensureWorkspace = async () => {
    const currentWorkspaceId = useChannelStore.getState().selectedChannelId
    if (currentWorkspaceId) return currentWorkspaceId

    const workspace = await createChannel('My Workspace')
    selectChannel(workspace.id)
    await refreshThreads(workspace.id)
    return workspace.id
  }

  const submitPrompt = async (message: string) => {
    const content = message.trim()
    if (!content || loading) return
    if (agents.length === 0) {
      toast.error('No installed agents are available.')
      return
    }

    setLoading(true)

    try {
      const workspaceId = await ensureWorkspace()
      navigate(route.threadsNew, {
        state: {
          workspaceId,
          title: normalizeTitle(content),
          initialPrompt: content,
        },
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to start thread')
      setLoading(false)
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden border-none bg-zinc-900 transition-all duration-500 light:border light:border-[var(--theme-modal-border)] light:bg-[var(--theme-bg-primary)] md:my-[16px] md:ml-[2px] md:mr-[16px] md:h-[calc(100%-32px)] md:rounded-[16px]">
      {currentWorkspace ? (
        <ChannelModelPicker channelId={currentWorkspace.id} className="absolute left-3 top-3 hidden md:block" />
      ) : null}

      <div className="flex h-full w-full flex-col items-center justify-center px-4">
        <div className="flex w-full max-w-[750px] flex-col items-center">
          <h1 className="mb-11 text-center text-xl text-white light:text-[var(--theme-text-primary)] md:text-2xl">
            How can I help you today?
          </h1>

          <ChatInput
            centered
            onSubmit={(text) => void submitPrompt(text)}
            disabled={loading || agents.length === 0}
            placeholder={currentWorkspace ? `Message ${currentWorkspace.name}` : 'Send a message'}
          />

          <HomeQuickActions
            actions={[
              {
                label: 'Open agents',
                onClick: () => navigate(route.settings.agents),
              },
              {
                label: 'Workspace settings',
                onClick: () => navigate(route.settings.general),
                show: Boolean(currentWorkspace),
              },
            ]}
          />
        </div>

        <HomeSuggestedMessages messages={starterMessages} onSelect={(message) => void submitPrompt(message)} />
      </div>
    </div>
  )
}
