import type {
  ChannelSummary,
  LlamaCppModelConfig,
  LlmPreferenceSettings,
  ProviderModelSummary,
} from '@/types/odyssey'
import llamaCppLogo from '@/assets/llama-cpp-provider.svg'
import openAiLogo from '@/assets/openai-provider.png'

export const OPENAI_PROVIDER = {
  name: 'OpenAI',
  value: 'openai',
  description: 'The standard option for most non-commercial use.',
  requiredConfig: ['OpenAiKey'] as const,
  logo: openAiLogo,
}

export const LLAMACPP_PROVIDER = {
  name: 'llama.cpp',
  value: 'llama_cpp',
  description: 'Run models locally via llama.cpp with HuggingFace GGUF files.',
  requiredConfig: ['LlamaCppHfRepoId', 'LlamaCppHfFilename', 'LlamaCppModelName'] as const,
  logo: llamaCppLogo,
}

export const AVAILABLE_LLM_PROVIDERS = [OPENAI_PROVIDER, LLAMACPP_PROVIDER]
export const WORKSPACE_LLM_PROVIDERS = AVAILABLE_LLM_PROVIDERS

export const autoScrollToSelectedLLMProvider = (selectedProvider: string | null | undefined, timeout = 100) => {
  if (!selectedProvider) return

  window.setTimeout(() => {
    const selectedButton = document.querySelector<HTMLElement>(`[data-llm-value="${CSS.escape(selectedProvider)}"]`)
    selectedButton?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, timeout)
}

export const groupProviderModels = (models: ProviderModelSummary[]) =>
  models.reduce<Record<string, ProviderModelSummary[]>>((groups, model) => {
    const organization = model.organization || 'Models'
    groups[organization] = [...(groups[organization] ?? []), model]
    return groups
  }, {})

export const getLlamaCppModels = (settings: LlmPreferenceSettings | null): LlamaCppModelConfig[] => {
  if (!settings) return []

  if (settings.LlamaCppModels.length > 0) {
    return settings.LlamaCppModels
  }

  if (!settings.LlamaCppModelName || !settings.LlamaCppHfRepoId || !settings.LlamaCppHfFilename) {
    return []
  }

  return [
    {
      modelName: settings.LlamaCppModelName,
      hfRepoId: settings.LlamaCppHfRepoId,
      hfFilename: settings.LlamaCppHfFilename,
    },
  ]
}

export const validatedModelSelection = (model: string, selectId = 'workspace-llm-model-select') => {
  try {
    const selectElement = document.getElementById(selectId) as HTMLSelectElement | null
    if (!selectElement) return model

    const matchingOption = selectElement.querySelector(`option[value="${CSS.escape(model)}"]`)
    if (matchingOption) return model

    return selectElement.querySelector('option')?.getAttribute('value') ?? model
  } catch {
    return model
  }
}

export const hasMissingCredentials = (
  settings: LlmPreferenceSettings | null,
  provider: string | null | undefined,
) => {
  if (!settings || !provider) return false
  if (provider === OPENAI_PROVIDER.value) return !settings.OpenAiKey
  if (provider === LLAMACPP_PROVIDER.value) {
    const models = getLlamaCppModels(settings)
    return (
      models.length === 0 ||
      models.some((model) => !model.modelName.trim() || !model.hfRepoId.trim() || !model.hfFilename.trim())
    )
  }
  return false
}

export const getProviderDefaultModel = (
  settings: LlmPreferenceSettings | null,
  provider: string | null | undefined,
) => {
  if (!settings || !provider) return ''
  if (provider === OPENAI_PROVIDER.value) return settings.OpenAiModelPref ?? ''
  if (provider === LLAMACPP_PROVIDER.value) {
    return settings.LlamaCppModelName ?? getLlamaCppModels(settings)[0]?.modelName ?? ''
  }
  return settings.LLMModel ?? ''
}

export const getEffectiveWorkspaceModel = (
  channel: ChannelSummary | undefined,
  settings: LlmPreferenceSettings | null,
) => {
  const effectiveProvider = channel?.chat_provider || settings?.LLMProvider
  const channelModel = channel?.chat_model?.trim()
  if (channelModel) return channelModel
  const providerDefaultModel = getProviderDefaultModel(settings, effectiveProvider)

  return providerDefaultModel || settings?.LLMModel || settings?.OpenAiModelPref || settings?.LlamaCppModelName || ''
}
