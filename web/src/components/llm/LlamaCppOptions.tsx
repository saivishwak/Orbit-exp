import { Plus, Trash } from '@phosphor-icons/react'

import type { LlamaCppModelConfig } from '@/types/odyssey'

export function LlamaCppBadge({ className }: { className?: string }) {
  return (
    <div
      className={`flex size-10 items-center justify-center rounded-xl bg-orange-500/15 text-[11px] font-semibold uppercase tracking-[0.18em] text-orange-300 light:bg-orange-500/12 light:text-orange-700 ${className ?? ''}`}
    >
      LC
    </div>
  )
}

const blankLlamaCppModel = (): LlamaCppModelConfig => ({
  hfRepoId: '',
  hfFilename: '',
  modelName: '',
})

type LlamaCppOptionsProps = {
  models: LlamaCppModelConfig[]
  selectedModelName: string
  onModelsChange: (models: LlamaCppModelConfig[]) => void
  onSelectedModelNameChange: (value: string) => void
}

export function LlamaCppOptions({
  models,
  selectedModelName,
  onModelsChange,
  onSelectedModelNameChange,
}: LlamaCppOptionsProps) {
  const configuredModels = models.length > 0 ? models : [blankLlamaCppModel()]
  const selectableModels = configuredModels.filter((model) => model.modelName.trim().length > 0)
  const resolvedSelectedModelName = selectableModels.some(
    (model) => model.modelName === selectedModelName,
  )
    ? selectedModelName
    : selectableModels[0]?.modelName ?? ''

  const updateModel = (index: number, field: keyof LlamaCppModelConfig, value: string) => {
    onModelsChange(
      configuredModels.map((model, currentIndex) =>
        currentIndex === index ? { ...model, [field]: value } : model,
      ),
    )

    if (field === 'modelName' && configuredModels[index]?.modelName === selectedModelName) {
      onSelectedModelNameChange(value)
    }
  }

  const addModel = () => {
    if (models.length === 0) {
      onModelsChange([blankLlamaCppModel()])
      return
    }

    onModelsChange([...configuredModels, blankLlamaCppModel()])
  }

  const removeModel = (index: number) => {
    const removedModel = configuredModels[index]
    const nextModels = configuredModels.filter((_, currentIndex) => currentIndex !== index)
    onModelsChange(nextModels)

    if (removedModel?.modelName === selectedModelName) {
      onSelectedModelNameChange(nextModels.find((model) => model.modelName.trim())?.modelName ?? '')
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-discord-text">Configured llama.cpp models</h2>
          <p className="mt-1 text-xs leading-5 text-discord-text-muted">
            Add one or more GGUF sources. These entries appear in the chat model selector.
          </p>
        </div>

        <button
          type="button"
          onClick={addModel}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-discord-border bg-[var(--input)] px-3 text-xs font-semibold text-discord-text transition-colors hover:border-[var(--theme-button-primary)]"
        >
          <Plus size={14} weight="bold" />
          Add model
        </button>
      </div>

      <div className="space-y-4">
        {configuredModels.map((model, index) => (
          <div
            key={`${model.modelName}-${index}`}
            className="rounded-2xl border border-discord-border bg-[var(--input)]/50 p-4"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-discord-text">Model {index + 1}</div>
                <div className="mt-1 text-xs text-discord-text-muted">
                  {model.modelName.trim() || 'Set a model name to make this selectable in chat.'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => removeModel(index)}
                className="inline-flex size-9 items-center justify-center rounded-xl border border-discord-border text-discord-text-muted transition-colors hover:border-rose-500/40 hover:text-rose-400"
                aria-label={`Remove llama.cpp model ${index + 1}`}
              >
                <Trash size={16} weight="bold" />
              </button>
            </div>

            <div className="grid gap-5 md:grid-cols-[minmax(0,280px)_minmax(0,280px)]">
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-discord-text">Model Name</label>
                <input
                  type="text"
                  value={model.modelName}
                  onChange={(event) => updateModel(index, 'modelName', event.currentTarget.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. qwen3.5-0.8b-q4"
                  className="h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-discord-text-muted"
                />
                <p className="text-xs leading-5 text-discord-text-muted">
                  This is the label used in workspace and chat model selection.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-semibold text-discord-text">HuggingFace Repo ID</label>
                <input
                  type="text"
                  value={model.hfRepoId}
                  onChange={(event) => updateModel(index, 'hfRepoId', event.currentTarget.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. unsloth/Qwen3.5-0.8B-GGUF"
                  className="h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-discord-text-muted"
                />
                <p className="text-xs leading-5 text-discord-text-muted">
                  The HuggingFace repository that contains the GGUF file.
                </p>
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="block text-sm font-semibold text-discord-text">HuggingFace Filename</label>
                <input
                  type="text"
                  value={model.hfFilename}
                  onChange={(event) => updateModel(index, 'hfFilename', event.currentTarget.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. Qwen3.5-0.8B-UD-Q4_K_XL.gguf"
                  className="h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-discord-text-muted"
                />
                <p className="text-xs leading-5 text-discord-text-muted">
                  The exact GGUF filename inside that repository.
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="max-w-[320px] space-y-2">
        <label className="block text-sm font-semibold text-discord-text">Default llama.cpp model</label>
        <select
          value={resolvedSelectedModelName}
          onChange={(event) => onSelectedModelNameChange(event.currentTarget.value)}
          className="h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {selectableModels.length === 0 ? (
            <option value="">Add and name a model first</option>
          ) : null}
          {selectableModels.map((model) => (
            <option key={model.modelName} value={model.modelName}>
              {model.modelName}
            </option>
          ))}
        </select>
        <p className="text-xs leading-5 text-discord-text-muted">
          This becomes the default workspace model when `llama.cpp` is the active provider.
        </p>
      </div>
    </div>
  )
}
