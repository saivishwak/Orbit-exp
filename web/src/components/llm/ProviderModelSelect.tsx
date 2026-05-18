import { useMemo, type ChangeEventHandler } from 'react'

import { useProviderModels } from '@/hooks/use-provider-models'
import { groupProviderModels } from '@/lib/llm'

const selectClassName =
  'h-11 w-full rounded-xl border border-discord-border bg-[var(--input)] px-3 text-sm text-discord-text outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70 [color-scheme:light] dark:[color-scheme:dark]'

type ProviderModelSelectProps = {
  provider: string | null | undefined
  apiKey?: string | boolean
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  required?: boolean
  disabled?: boolean
  className?: string
  onChange?: ChangeEventHandler<HTMLSelectElement>
}

export function ProviderModelSelect({
  provider,
  apiKey,
  id,
  name,
  value,
  defaultValue,
  required,
  disabled,
  className,
  onChange,
}: ProviderModelSelectProps) {
  const { models, loading } = useProviderModels(provider, apiKey)
  const groupedModels = useMemo(() => groupProviderModels(models), [models])
  const resolvedClassName = className ? `${selectClassName} ${className}` : selectClassName
  const isDisabled = disabled || loading

  if (loading) {
    return (
      <select id={id} name={name} disabled className={resolvedClassName}>
        <option>-- loading available models --</option>
      </select>
    )
  }

  if (models.length === 0) {
    return (
      <select
        id={id}
        name={name}
        disabled={isDisabled}
        required={required}
        defaultValue={defaultValue ?? ''}
        className={resolvedClassName}
        onChange={onChange}
      >
        <option value={defaultValue ?? ''}>
          {defaultValue?.trim().length ? defaultValue : '-- no models available --'}
        </option>
      </select>
    )
  }

  if (typeof value === 'string') {
    return (
      <select
        id={id}
        name={name}
        value={value}
        required={required}
        disabled={isDisabled}
        className={resolvedClassName}
        onChange={onChange}
      >
        {Object.entries(groupedModels).map(([organization, entries]) => (
          <optgroup key={organization} label={organization}>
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

  return (
    <select
      id={id}
      name={name}
      required={required}
      disabled={isDisabled}
      defaultValue={defaultValue ?? models[0]?.id}
      className={resolvedClassName}
      onChange={onChange}
    >
      {Object.entries(groupedModels).map(([organization, entries]) => (
        <optgroup key={organization} label={organization}>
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
