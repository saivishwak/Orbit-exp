import {
  MagnifyingGlass,
  WarningCircle,
} from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { OpenAiBadge } from '@/components/llm/OpenAiOptions'
import { route } from '@/constants/routes'
import {
  AVAILABLE_LLM_PROVIDERS,
  OPENAI_PROVIDER,
  WORKSPACE_LLM_PROVIDERS,
  autoScrollToSelectedLLMProvider,
  getProviderDefaultModel,
  groupProviderModels,
  getEffectiveWorkspaceModel,
  hasMissingCredentials,
  validatedModelSelection,
} from '@/lib/llm'
import { cn } from '@/lib/utils'
import { useProviderModels } from '@/hooks/use-provider-models'
import { odysseyClient } from '@/services/odyssey-client'
import { useChatLlmStore } from '@/stores/chat-llm-store'
import { useChannelStore } from '@/stores/channel-store'
import type { ChannelSummary, LlmPreferenceSettings } from '@/types/odyssey'

type WorkspaceSelection = {
  provider: string
  model: string
}

const resolveWorkspaceSelection = (
  channel: ChannelSummary | undefined,
  settings: LlmPreferenceSettings | null,
  override?: WorkspaceSelection,
): WorkspaceSelection => {
  if (override?.provider.trim() && override.model.trim()) {
    return {
      provider: override.provider.trim(),
      model: override.model.trim(),
    }
  }

  const channelProvider = channel?.chat_provider?.trim()
  const channelModel = channel?.chat_model?.trim()
  const provider = channelProvider || settings?.LLMProvider || OPENAI_PROVIDER.value
  const model = channelModel || getProviderDefaultModel(settings, provider) || settings?.LLMModel || ''

  return { provider, model }
}

function NoSetupWarning({ showing, provider, onSetupClick }: { showing: boolean; provider: string; onSetupClick: () => void }) {
  if (!showing) return null

  const providerName = AVAILABLE_LLM_PROVIDERS.find((p) => p.value === provider)?.name ?? provider

  return (
    <div className="flex items-start gap-1.5">
      <WarningCircle size={16} className="mt-0.5 shrink-0 text-[var(--theme-text-primary)]" />
      <p className="text-[13px] leading-5 text-[var(--theme-text-primary)]">
        {providerName} is not configured for this app yet.{' '}
        <span
          onClick={onSetupClick}
          className="cursor-pointer font-semibold text-[var(--theme-accent-text)] hover:underline"
          role="button"
        >
          Update provider settings
        </span>
      </p>
    </div>
  )
}

function ChatModelSelection({
  provider,
  selectedModel,
  onChange,
}: {
  provider: string
  selectedModel: string
  onChange: (value: string) => void
}) {
  const { models, loading } = useProviderModels(provider)
  const groupedModels = useMemo(() => groupProviderModels(models), [models])

  if (loading) {
    return (
      <select
        required
        disabled
        className="h-8 w-full cursor-not-allowed rounded-lg border border-[var(--theme-chat-input-border)] bg-[var(--theme-bg-chat-input)] px-2.5 text-sm text-[var(--theme-text-primary)] outline-none"
      >
        <option>-- waiting for models --</option>
      </select>
    )
  }

  if (models.length === 0) {
    return (
      <select
        id="workspace-llm-model-select"
        required
        disabled
        value={selectedModel}
        className="h-8 w-full cursor-not-allowed rounded-lg border border-[var(--theme-chat-input-border)] bg-[var(--theme-bg-chat-input)] px-2.5 text-sm text-[var(--theme-text-primary)] outline-none"
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        <option value={selectedModel || ''}>{selectedModel || '-- no models available --'}</option>
      </select>
    )
  }

  const groupedEntries = Object.entries(groupedModels).map(([label, entries]) => {
    if (label === 'OpenAi') return ['General models', entries] as const
    if (label === 'Your Fine-Tunes') return ['Discovered models', entries] as const
    return [label, entries] as const
  })

  return (
    <select
      id="workspace-llm-model-select"
      required
      value={selectedModel}
      onChange={(event) => onChange(event.currentTarget.value)}
      className="h-8 w-full cursor-pointer rounded-lg border border-[var(--theme-chat-input-border)] bg-[var(--theme-bg-chat-input)] px-2.5 text-sm text-[var(--theme-text-primary)] outline-none"
    >
      {groupedEntries.map(([label, entries]) => (
        <optgroup key={label} label={label}>
          {entries.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

export function ChannelModelPicker({
  channelId,
  className,
}: {
  channelId?: string
  className?: string
}) {
  const navigate = useNavigate()
  const currentChannel = useChannelStore((state) =>
    channelId ? state.channels.find((channel) => channel.id === channelId) : undefined,
  )
  const refreshChannels = useChannelStore((state) => state.refreshChannels)
  const upsertChannel = useChannelStore((state) => state.upsertChannel)
  const temporaryOverride = useChatLlmStore((state) =>
    channelId ? state.channelOverrides[channelId] : undefined,
  )
  const setChannelOverride = useChatLlmStore((state) => state.setChannelOverride)
  const clearChannelOverride = useChatLlmStore((state) => state.clearChannelOverride)
  const [showSelector, setShowSelector] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [settings, setSettings] = useState<LlmPreferenceSettings | null>(null)
  const [selectedProvider, setSelectedProvider] = useState(OPENAI_PROVIDER.value)
  const [selectedModel, setSelectedModel] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const visibleProviders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return WORKSPACE_LLM_PROVIDERS
    return WORKSPACE_LLM_PROVIDERS.filter((provider) => provider.name.toLowerCase().includes(query))
  }, [searchQuery])

  const baseSelection = useMemo(
    () => resolveWorkspaceSelection(currentChannel, settings, undefined),
    [currentChannel, settings],
  )
  const activeSelection = useMemo(
    () => resolveWorkspaceSelection(currentChannel, settings, temporaryOverride),
    [currentChannel, settings, temporaryOverride],
  )
  const hasChanges = selectedProvider !== baseSelection.provider || selectedModel !== baseSelection.model

  const loadState = useCallback(async () => {
    setLoading(true)
    try {
      if (channelId) {
        await refreshChannels()
      }
      setSettings(await odysseyClient.getLlmPreferences())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load workspace model settings')
    } finally {
      setLoading(false)
    }
  }, [channelId, refreshChannels])

  const openSelector = useCallback(() => {
    setSearchQuery('')
    setShowSelector(true)
    void loadState()
  }, [loadState])

  const closeSelector = useCallback(() => {
    setShowSelector(false)
    setSearchQuery('')
  }, [])

  useEffect(() => {
    void loadState()
  }, [loadState])

  useEffect(() => {
    setSelectedProvider(activeSelection.provider)
    setSelectedModel(activeSelection.model)
    autoScrollToSelectedLLMProvider(activeSelection.provider)
  }, [activeSelection.model, activeSelection.provider])

  useEffect(() => {
    if (!showSelector) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeSelector()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [closeSelector, showSelector])

  const missingCredentials = hasMissingCredentials(settings, selectedProvider)
  const modelName = activeSelection.model || getEffectiveWorkspaceModel(currentChannel, settings) || 'Select model'

  const updateSelection = useCallback((provider: string, model: string) => {
    setSelectedProvider(provider)
    setSelectedModel(model)

    if (!channelId) return

    if (provider === baseSelection.provider && model === baseSelection.model) {
      clearChannelOverride(channelId)
      return
    }

    setChannelOverride(channelId, provider, model)
  }, [
    baseSelection.model,
    baseSelection.provider,
    channelId,
    clearChannelOverride,
    setChannelOverride,
  ])

  const handleSave = async () => {
    if (!channelId) {
      toast.error('Select a workspace first')
      return
    }

    const nextModel = validatedModelSelection(selectedModel)
    if (!nextModel) {
      toast.error('Select a valid model first')
      return
    }

    setSaving(true)
    try {
      const updatedChannel = await odysseyClient.updateChannelLlmPreferences({
        channel_id: channelId,
        chat_provider: selectedProvider,
        chat_model: nextModel,
      })
      upsertChannel(updatedChannel)
      clearChannelOverride(channelId)
      setSelectedProvider(selectedProvider)
      setSelectedModel(nextModel)
      setShowSelector(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to update workspace model')
    } finally {
      setSaving(false)
    }
  }

  const selectedProviderLabel =
    AVAILABLE_LLM_PROVIDERS.find((provider) => provider.value === selectedProvider)?.name ?? selectedProvider

  return (
    <>
      {showSelector ? (
        <div className="fixed inset-0 z-20" onClick={closeSelector} aria-hidden="true" />
      ) : null}

      <div className={cn('z-30', className)}>
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => (showSelector ? closeSelector() : openSelector())}
            aria-expanded={showSelector}
            aria-haspopup="dialog"
            className={`group flex items-center rounded-full border-none px-2.5 py-1 transition-all ${
              showSelector ? 'bg-zinc-700 light:bg-[var(--theme-sidebar-subitem-selected)]' : 'hover:bg-zinc-700 light:hover:bg-[var(--theme-sidebar-subitem-hover)]'
            }`}
          >
            <span
              className={`text-xs ${
                showSelector
                  ? 'text-white light:text-[var(--theme-accent-text)]'
                  : 'text-zinc-500 group-hover:text-white light:text-[var(--theme-text-secondary)] light:group-hover:text-[var(--theme-text-primary)]'
              }`}
            >
              {modelName || 'Select model'}
            </span>
          </button>

          {showSelector ? (
            <div className="absolute left-0 top-full mt-1 w-[620px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-zinc-700 bg-zinc-800 shadow-lg light:border-[var(--theme-sidebar-border)] light:bg-[var(--theme-popup-menu-bg)]">
            {loading ? (
              <div className="flex h-[388px] items-center justify-center text-sm text-zinc-400 light:text-[var(--theme-text-secondary)]">
                Loading workspace model settings...
              </div>
            ) : (
              <div className="flex h-[388px]">
                <div className="flex h-full w-[40%] flex-col gap-4 border-r border-zinc-700 p-2 light:border-[var(--theme-sidebar-border)]">
                  <div className="relative mx-2 shrink-0">
                    <MagnifyingGlass
                      size={14}
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 light:text-[var(--theme-settings-input-placeholder)]"
                      weight="bold"
                    />
                    <input
                      id="llm-search-input"
                      type="search"
                      value={searchQuery}
                      placeholder="Search providers"
                      onChange={(event) => setSearchQuery(event.currentTarget.value)}
                      className="h-8 w-full rounded-lg border border-zinc-900 bg-zinc-900 pl-8 pr-2.5 text-sm text-white outline-none placeholder:text-zinc-500 light:border-[var(--theme-chat-input-border)] light:bg-[var(--theme-bg-chat-input)] light:text-[var(--theme-text-primary)] light:placeholder:text-[var(--theme-settings-input-placeholder)]"
                    />
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col gap-0 overflow-y-auto">
                    {visibleProviders.map((provider) => {
                      const active = provider.value === selectedProvider

                      return (
                        <button
                          key={provider.value}
                          type="button"
                          data-llm-value={provider.value}
                          className={`flex cursor-pointer items-center gap-2 rounded-md border-none px-2.5 py-1.5 text-left transition-colors ${
                            active
                              ? 'bg-zinc-700 light:bg-[var(--theme-sidebar-thread-selected)]'
                              : 'bg-transparent hover:bg-zinc-700/50 light:hover:bg-[var(--theme-sidebar-subitem-hover)]'
                          }`}
                          onClick={() => {
                            const isProviderChange = provider.value !== selectedProvider
                            const nextModel = getProviderDefaultModel(settings, provider.value)
                            if (isProviderChange) {
                              updateSelection(provider.value, nextModel)
                            }
                            autoScrollToSelectedLLMProvider(provider.value, 50)
                          }}
                        >
                          {'logo' in provider ? (
                            <img src={provider.logo} alt={`${provider.name} logo`} className="h-6 w-6 rounded" />
                          ) : (
                            <OpenAiBadge className="size-6 rounded text-[9px]" />
                          )}
                          <span className="text-sm text-white light:text-[var(--theme-text-primary)]">{provider.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex h-full w-[60%] flex-col gap-2.5 p-[18px]">
                  <div className="flex flex-col gap-[15px]">
                    <div className="flex flex-col gap-1.5">
                      <p className="text-sm font-medium text-white light:text-[var(--theme-text-primary)]">
                        Available models · {selectedProviderLabel}
                      </p>
                      <p className="text-xs font-medium text-zinc-400 light:text-[var(--theme-text-secondary)]">
                        The top chat selection is used immediately. Save only if you want to keep it as the workspace default.
                      </p>
                    </div>

                    {!missingCredentials ? (
                      <ChatModelSelection
                        provider={selectedProvider}
                        selectedModel={selectedModel}
                        onChange={(value) => {
                          updateSelection(selectedProvider, value)
                        }}
                      />
                    ) : null}
                  </div>

                  <NoSetupWarning
                    showing={missingCredentials}
                    provider={selectedProvider}
                    onSetupClick={() => {
                      setShowSelector(false)
                      navigate(route.settings.llm)
                    }}
                  />

                  {hasChanges && !missingCredentials ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave()}
                      className="mt-auto h-8 w-full cursor-pointer rounded-lg border-none bg-white px-4 py-1.5 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-70 light:bg-[var(--theme-button-primary)] light:text-white light:hover:opacity-90"
                    >
                      {saving ? 'Saving...' : 'Save as default'}
                    </button>
                  ) : null}
                </div>
              </div>
            )}
            </div>
          ) : null}
        </div>
      </div>

    </>
  )
}
