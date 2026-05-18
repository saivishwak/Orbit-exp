import {
  CaretUpDown,
  Cpu,
  MagnifyingGlass,
  Package,
  X,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'

import { AgentBrandIcon } from '@app/components/AgentBrandIcon'
import { OpenAiOptions } from '@app/components/llm/OpenAiOptions'
import { LlamaCppOptions } from '@app/components/llm/LlamaCppOptions'
import { Button, RadioGroup, RadioGroupItem } from '@app/components/ui'
import { SettingsLayout } from '@app/components/SettingsLayout'
import { route } from '@/constants/routes'
import {
  AVAILABLE_LLM_PROVIDERS,
  LLAMACPP_PROVIDER,
  OPENAI_PROVIDER,
  getLlamaCppModels,
} from '@/lib/llm'
import { odysseyClient } from '@/services/odyssey-client'
import { useAgentStore } from '@/stores/agent-store'
import { useAppSettings, type ThemeMode } from '@/stores/app-settings'
import { useChannelStore } from '@/stores/channel-store'
import type {
  LlamaCppModelConfig,
  LlmPreferenceSettings,
  UpdateLlmPreferencesInput,
} from '@/types/odyssey'

const FONT_SIZE_KEY = 'odyseya-pp.interface.fontSize'

export function SettingsIndexPage() {
  return <Navigate to={route.settings.general} replace />
}

export function GeneralSettingsPage() {
  const channels = useChannelStore((state) => state.channels)
  const selectedChannelId = useChannelStore((state) => state.selectedChannelId)
  const refreshChannels = useChannelStore((state) => state.refreshChannels)
  const upsertChannel = useChannelStore((state) => state.upsertChannel)
  const agents = useAgentStore((state) => state.agents)
  const refreshAgents = useAgentStore((state) => state.refreshAgents)
  const [selectedAgentKey, setSelectedAgentKey] = useState('__none__')
  const [savingWorkspaceAgent, setSavingWorkspaceAgent] = useState(false)

  useEffect(() => {
    void refreshChannels().catch(() => undefined)
    void refreshAgents().catch(() => undefined)
  }, [refreshAgents, refreshChannels])

  const activeWorkspace = useMemo(
    () => channels.find((channel) => channel.id === selectedChannelId) ?? channels[0],
    [channels, selectedChannelId],
  )

  useEffect(() => {
    if (!activeWorkspace?.default_agent_bundle_ref || !activeWorkspace.default_agent_id) {
      setSelectedAgentKey('__none__')
      return
    }

    const matchingAgent = agents.find(
      (agent) =>
        agent.bundle_ref === activeWorkspace.default_agent_bundle_ref &&
        agent.agent_id === activeWorkspace.default_agent_id,
    )
    setSelectedAgentKey(matchingAgent?.key ?? '__none__')
  }, [activeWorkspace, agents])

  const handleSaveWorkspaceDefaultAgent = async () => {
    if (!activeWorkspace) {
      toast.error('Select a workspace first.')
      return
    }

    const selectedAgent = agents.find((agent) => agent.key === selectedAgentKey)
    setSavingWorkspaceAgent(true)

    try {
      const updatedChannel = await odysseyClient.updateChannelDefaultAgent({
        channel_id: activeWorkspace.id,
        default_agent_bundle_ref: selectedAgent?.bundle_ref ?? null,
        default_agent_id: selectedAgent?.agent_id ?? null,
      })
      upsertChannel(updatedChannel)
      toast.success('Workspace default agent saved.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save workspace default agent')
    } finally {
      setSavingWorkspaceAgent(false)
    }
  }

  return (
    <SettingsLayout
      title="General"
      description="Control workspace-level defaults and local Oddyssey shell preferences."
    >
      <div className="grid gap-4">
        <div className="theme-settings-card p-5">
          <h2 className="mb-2 text-sm font-semibold text-discord-text">Workspace default agent</h2>
          <div className="text-xs text-discord-text-muted">
            New threads in {activeWorkspace?.name ?? 'the active workspace'} start on the thread setup screen with this agent preselected.
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-discord-text-muted">Active workspace</div>
              <div className="text-sm font-semibold text-discord-text">{activeWorkspace?.name ?? 'No workspace selected'}</div>
            </div>

            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-discord-text-muted">Default agent</div>
              <select
                value={selectedAgentKey}
                onChange={(event) => setSelectedAgentKey(event.currentTarget.value)}
                disabled={!activeWorkspace || agents.length === 0 || savingWorkspaceAgent}
                className="h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="__none__">No default agent</option>
                {agents.map((agent) => (
                  <option key={agent.key} value={agent.key}>
                    {agent.display_name} ({agent.agent_id})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => void handleSaveWorkspaceDefaultAgent()} disabled={!activeWorkspace || savingWorkspaceAgent}>
                {savingWorkspaceAgent ? 'Saving...' : 'Save workspace default'}
              </Button>
            </div>
          </div>
        </div>

        <div className="theme-settings-card p-5">
          <h2 className="mb-2 text-sm font-semibold text-discord-text">About</h2>
          <div className="text-xs text-discord-text-muted">Oddyssey version {typeof VERSION !== 'undefined' ? VERSION : 'dev'}</div>
        </div>
      </div>
    </SettingsLayout>
  )
}

function ProviderBadge({ provider, className }: { provider: string; className?: string }) {
  const providerDefinition = AVAILABLE_LLM_PROVIDERS.find((entry) => entry.value === provider)
  if (providerDefinition?.logo) {
    return (
      <img
        src={providerDefinition.logo}
        alt={`${providerDefinition.name} logo`}
        className={`h-8 w-8 shrink-0 rounded-md object-contain ${className ?? ''}`}
      />
    )
  }
  return (
    <div
      className={`flex items-center justify-center rounded-md bg-[var(--theme-sidebar-item-default)] text-[var(--theme-text-secondary)] ${className ?? 'size-8'}`}
      aria-hidden="true"
    >
      <Cpu size={16} weight="bold" />
    </div>
  )
}

export function ProviderConfigurationPage() {
  const formRef = useRef<HTMLFormElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const [settings, setSettings] = useState<LlmPreferenceSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [selectedProvider, setSelectedProvider] = useState(OPENAI_PROVIDER.value)
  const [llamaCppModels, setLlamaCppModels] = useState<LlamaCppModelConfig[]>([])
  const [selectedLlamaCppModelName, setSelectedLlamaCppModelName] = useState('')
  const [searchMenuOpen, setSearchMenuOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    let active = true

    void odysseyClient
      .getLlmPreferences()
      .then((nextSettings) => {
        if (!active) return
        setSettings(nextSettings)
        setSelectedProvider(nextSettings.LLMProvider || OPENAI_PROVIDER.value)
        const nextLlamaCppModels = getLlamaCppModels(nextSettings)
        setLlamaCppModels(nextLlamaCppModels)
        setSelectedLlamaCppModelName(
          nextSettings.LlamaCppModelName || nextLlamaCppModels[0]?.modelName || '',
        )
      })
      .catch((error) => {
        if (!active) return
        toast.error(error instanceof Error ? error.message : 'Unable to load provider configuration')
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const filteredProviders = searchQuery.trim()
    ? AVAILABLE_LLM_PROVIDERS.filter((p) => p.name.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : AVAILABLE_LLM_PROVIDERS

  const selectedProviderObj = AVAILABLE_LLM_PROVIDERS.find((p) => p.value === selectedProvider)

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()

    const form = event?.currentTarget ?? formRef.current
    if (!form) return

    const formData = new FormData(form)
    setSaving(true)

    try {
      const payload: UpdateLlmPreferencesInput = { LLMProvider: selectedProvider }

      if (selectedProvider === OPENAI_PROVIDER.value) {
        payload.OpenAiKey = String(formData.get('OpenAiKey') ?? '')
        payload.OpenAiModelPref = String(formData.get('OpenAiModelPref') ?? '')
      } else if (selectedProvider === LLAMACPP_PROVIDER.value) {
        payload.LlamaCppModels = llamaCppModels.map((model) => ({
          modelName: model.modelName.trim(),
          hfRepoId: model.hfRepoId.trim(),
          hfFilename: model.hfFilename.trim(),
        }))
        payload.LlamaCppModelName = selectedLlamaCppModelName.trim()
      }

      const nextSettings = await odysseyClient.updateLlmPreferences(payload)
      setSettings(nextSettings)
      const nextLlamaCppModels = getLlamaCppModels(nextSettings)
      setLlamaCppModels(nextLlamaCppModels)
      setSelectedLlamaCppModelName(
        nextSettings.LlamaCppModelName || nextLlamaCppModels[0]?.modelName || '',
      )
      setHasChanges(false)
      toast.success('Provider configuration saved successfully.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save provider configuration')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsLayout
      title="Provider Configuration"
      description="Configure the LLM provider credentials and default chat model for Oddyssey workspaces."
    >
      {loading ? (
        <div className="theme-settings-card p-5 text-sm text-discord-text-muted">Loading provider configuration...</div>
      ) : (
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          {hasChanges ? (
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? 'Saving...' : 'Save changes'}
              </Button>
            </div>
          ) : null}

          <div className="theme-settings-card p-5">
            <div className="mb-4 text-sm font-semibold text-discord-text">Provider</div>

            <div className="relative max-w-[640px]">
              {searchMenuOpen ? (
                <div
                  className="fixed inset-0 z-10 bg-black/70 backdrop-blur-sm"
                  onClick={() => setSearchMenuOpen(false)}
                />
              ) : null}

              {searchMenuOpen ? (
                <div className="relative z-20 min-h-[64px] max-h-[310px] w-full rounded-lg border-2 border-[var(--theme-button-primary)] bg-[var(--input)]">
                  <div className="flex flex-col gap-y-1">
                    <div className="sticky top-0 z-10 mx-4 flex items-center border-b border-discord-border bg-[var(--input)]">
                      <MagnifyingGlass
                        size={20}
                        weight="bold"
                        className="absolute left-0 z-30 my-2 text-discord-text"
                      />
                      <input
                        ref={searchInputRef}
                        type="text"
                        autoComplete="off"
                        placeholder="Search LLM providers"
                        className="z-20 my-2 h-[38px] w-full border-none bg-transparent pl-8 pr-4 py-1 text-sm text-discord-text outline-none placeholder:text-discord-text-muted placeholder:font-medium"
                        onChange={(e) => setSearchQuery(e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.preventDefault()
                        }}
                      />
                      <X
                        size={20}
                        weight="bold"
                        className="cursor-pointer text-discord-text hover:text-discord-text-muted"
                        onClick={() => {
                          if (searchQuery.length > 0) {
                            setSearchQuery('')
                            if (searchInputRef.current) searchInputRef.current.value = ''
                          } else {
                            setSearchMenuOpen(false)
                          }
                        }}
                      />
                    </div>
                    <div className="flex max-h-[245px] flex-1 flex-col gap-y-1 overflow-y-auto pb-4 pl-4 pr-2">
                      {filteredProviders.map((provider) => (
                        <button
                          key={provider.value}
                          type="button"
                          className={`flex w-full cursor-pointer items-center gap-x-4 rounded-lg border-none p-2 text-left transition-all ${
                            selectedProvider === provider.value
                              ? 'bg-[var(--theme-button-primary)]/10'
                              : 'bg-transparent hover:bg-[var(--theme-button-primary)]/5'
                          }`}
                          onClick={() => {
                            setSelectedProvider(provider.value)
                            setSearchMenuOpen(false)
                            setSearchQuery('')
                            setHasChanges(true)
                          }}
                        >
                          <ProviderBadge provider={provider.value} className="size-8 rounded-md text-[9px]" />
                          <div className="flex flex-col text-left">
                            <span className="text-sm font-semibold text-discord-text">{provider.name}</span>
                            <span className="mt-0.5 text-xs text-discord-text-muted">{provider.description}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between rounded-[20px] border-2 border-transparent bg-[var(--input)] p-[14px] text-left transition-all duration-300 hover:border-[var(--theme-button-primary)]"
                  onClick={() => {
                    setSearchMenuOpen(true)
                    setSearchQuery('')
                  }}
                >
                  <div className="flex items-center gap-4">
                    <ProviderBadge provider={selectedProvider} />
                    <div>
                      <div className="text-sm font-semibold text-discord-text">{selectedProviderObj?.name ?? selectedProvider}</div>
                      <div className="mt-1 text-xs text-discord-text-muted">{selectedProviderObj?.description ?? ''}</div>
                    </div>
                  </div>
                  <CaretUpDown size={24} weight="bold" className="text-discord-text-muted" />
                </button>
              )}
            </div>
          </div>

          {selectedProvider === OPENAI_PROVIDER.value ? (
            <div onChange={() => setHasChanges(true)} className="theme-settings-card p-5">
              <OpenAiOptions settings={settings} />
            </div>
          ) : null}

          {selectedProvider === LLAMACPP_PROVIDER.value ? (
            <div className="theme-settings-card p-5">
              <LlamaCppOptions
                models={llamaCppModels}
                selectedModelName={selectedLlamaCppModelName}
                onModelsChange={(nextModels) => {
                  setLlamaCppModels(nextModels)
                  if (!nextModels.some((model) => model.modelName === selectedLlamaCppModelName)) {
                    setSelectedLlamaCppModelName(nextModels.find((model) => model.modelName.trim())?.modelName ?? '')
                  }
                  setHasChanges(true)
                }}
                onSelectedModelNameChange={(value) => {
                  setSelectedLlamaCppModelName(value)
                  setHasChanges(true)
                }}
              />
            </div>
          ) : null}
        </form>
      )}
    </SettingsLayout>
  )
}

export function InterfaceSettingsPage() {
  const theme = useAppSettings((state) => state.theme)
  const setTheme = useAppSettings((state) => state.setTheme)
  const [size, setSize] = useState(16)

  useEffect(() => {
    const stored = localStorage.getItem(FONT_SIZE_KEY)
    if (!stored) return
    const parsed = Number.parseFloat(stored)
    if (!Number.isNaN(parsed)) {
      setSize(parsed)
    }
  }, [])

  const applyFontSize = (value: number) => {
    setSize(value)
    document.documentElement.style.setProperty('--font-size-base', `${value}px`)
    localStorage.setItem(FONT_SIZE_KEY, `${value}px`)
  }

  return (
    <SettingsLayout
      title="Interface"
      description="Tune the Oddyssey appearance, theme, and reading density."
    >
      <div className="space-y-4">
        <div className="theme-settings-card p-5">
          <h2 className="mb-3 text-sm font-semibold text-discord-text">Theme mode</h2>
          <RadioGroup value={theme} onValueChange={(value) => setTheme(value as ThemeMode)} className="space-y-3">
            {[
              ['system', 'System'],
              ['light', 'Light'],
              ['dark', 'Dark'],
            ].map(([value, label]) => (
              <label key={value} className="theme-sidebar-subtle flex items-center gap-2 rounded-xl px-4 py-3 text-discord-text">
                <RadioGroupItem value={value} id={`theme-${value}`} />
                <span>{label}</span>
              </label>
            ))}
          </RadioGroup>
        </div>

        <div className="theme-settings-card p-5">
          <h2 className="mb-2 text-sm font-semibold text-discord-text">Text size</h2>
          <div className="flex items-center gap-3">
            <input
              type="number"
              min={12}
              max={24}
              step={1}
              value={size}
              onChange={(e) => {
                const val = Number.parseInt(e.currentTarget.value, 10)
                if (!Number.isNaN(val) && val >= 12 && val <= 24) applyFontSize(val)
              }}
              className="h-10 w-20 rounded-xl border border-discord-border bg-[var(--input)] px-3 text-center text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="text-xs text-discord-text-muted">px (12-24)</span>
          </div>
        </div>
      </div>
    </SettingsLayout>
  )
}

export function AgentsPage() {
  const agents = useAgentStore((state) => state.agents)
  const refreshAgents = useAgentStore((state) => state.refreshAgents)

  useEffect(() => {
    void refreshAgents().catch(() => undefined)
  }, [refreshAgents])

  return (
    <SettingsLayout
      title="Agents"
      description="Browse the agents installed in the Oddyssey runtime and inspect their execution model bindings."
    >
      <div className="flex-1 overflow-y-auto">
        {agents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-discord-text-muted">
            <Package size={32} className="mb-3 opacity-15" />
            <span className="text-sm">No installed agents available</span>
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <div key={agent.key} className="theme-settings-card overflow-hidden rounded-2xl p-5 shadow-none">
              <div className="pb-2">
                <div className="flex items-center gap-3">
                  <AgentBrandIcon className="size-10" alt={`${agent.display_name} icon`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{agent.display_name}</span>
                      {agent.is_default ? (
                        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">Default</span>
                      ) : null}
                    </div>
                    <div className="text-[10px] text-muted-foreground">@{agent.agent_id}</div>
                  </div>
                </div>
              </div>
              <p className="mb-2 text-xs text-discord-text-muted">
                {agent.description ?? `${agent.bundle_namespace}/${agent.bundle_id}@${agent.bundle_version}`}
              </p>
              <div className="text-[10px] text-discord-text-muted">
                Bundle: {agent.bundle_namespace}/{agent.bundle_id}@{agent.bundle_version}
              </div>
              <div className="mt-1 flex items-center gap-1 text-[10px] text-discord-text-muted">
                <Cpu size={12} />
                {agent.model.provider}/{agent.model.name}
              </div>
            </div>
          ))}
        </div>
      </div>
    </SettingsLayout>
  )
}
