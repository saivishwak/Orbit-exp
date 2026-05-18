import { useEffect, useMemo, useState } from 'react'

import { odysseyClient } from '@/services/odyssey-client'
import type { ProviderModelSummary } from '@/types/odyssey'

type ProviderApiKey = string | boolean | undefined

export function useProviderModels(provider: string | null | undefined, apiKey?: ProviderApiKey) {
  const [models, setModels] = useState<ProviderModelSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | undefined>()

  const apiKeyOverride = useMemo(
    () => (typeof apiKey === 'string' && apiKey.trim().length > 0 ? apiKey : undefined),
    [apiKey],
  )

  useEffect(() => {
    if (!provider) {
      setModels([])
      setLoading(false)
      setError(undefined)
      return
    }

    let active = true
    setLoading(true)
    setError(undefined)

    void odysseyClient
      .listProviderModels(provider, apiKeyOverride)
      .then((discovered) => {
        if (!active) return
        setModels(discovered)
      })
      .catch((reason) => {
        if (!active) return
        setModels([])
        setError(reason instanceof Error ? reason.message : 'Unable to load models')
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [apiKeyOverride, provider])

  return { models, loading, error }
}
