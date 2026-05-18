import { useEffect, useMemo, useState } from 'react'

import { ProviderModelSelect } from '@/components/llm/ProviderModelSelect'
import type { LlmPreferenceSettings } from '@/types/odyssey'

const maskedSecret = '*'.repeat(20)

export function OpenAiBadge({ className }: { className?: string }) {
  return (
    <div
      className={`flex size-10 items-center justify-center rounded-xl bg-emerald-500/15 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-300 light:bg-emerald-500/12 light:text-emerald-700 ${className ?? ''}`}
    >
      OA
    </div>
  )
}

export function OpenAiOptions({
  settings,
  credentialsOnly = false,
}: {
  settings: LlmPreferenceSettings | null
  credentialsOnly?: boolean
}) {
  const maskedValue = useMemo(() => (settings?.OpenAiKey ? maskedSecret : ''), [settings?.OpenAiKey])
  const [inputValue, setInputValue] = useState(maskedValue)
  const [openAiKey, setOpenAiKey] = useState<string | boolean>(settings?.OpenAiKey ?? false)
  const [selectedModel, setSelectedModel] = useState(settings?.OpenAiModelPref ?? settings?.LLMModel ?? '')

  useEffect(() => {
    setInputValue(maskedValue)
    setOpenAiKey(settings?.OpenAiKey ?? false)
    setSelectedModel(settings?.OpenAiModelPref ?? settings?.LLMModel ?? '')
  }, [maskedValue, settings?.OpenAiKey, settings?.OpenAiModelPref, settings?.LLMModel])

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,280px)_minmax(0,280px)]">
      <div className="space-y-2">
        <label className="block text-sm font-semibold text-discord-text">API Key</label>
        <input
          type="password"
          name="OpenAiKey"
          value={inputValue}
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="OpenAI API Key"
          className="h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-discord-text-muted"
          onChange={(event) => setInputValue(event.currentTarget.value)}
          onBlur={() => {
            const nextValue = inputValue.trim()
            setOpenAiKey(nextValue.length ? nextValue : settings?.OpenAiKey ?? false)
          }}
        />
        <p className="text-xs leading-5 text-discord-text-muted">
          Enter the key here and the model dropdown will refresh from OpenAI.
        </p>
      </div>

      {!credentialsOnly ? (
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-discord-text">Chat Model Selection</label>
          <input type="hidden" name="OpenAiModelPref" value={selectedModel} />
          <ProviderModelSelect
            provider="openai"
            apiKey={openAiKey}
            id="openai-model-preference"
            required
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.currentTarget.value)}
          />
          <p className="text-xs leading-5 text-discord-text-muted">
            The saved model becomes the default workspace model unless a workspace-level override is selected in chat.
          </p>
        </div>
      ) : null}
    </div>
  )
}
