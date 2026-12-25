'use client'

import { useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  useViewPreferences,
  type ViewPreferenceAction,
} from '@/lib/personalization/react'
import type { ViewPreferenceHost } from '@/components/ui/components/use-view-heading'
import type { ViewPreference } from '@/lib/personalization/views'
import {
  fetchViewPreference,
  updateViewPreference,
} from '@/lib/client/view-preferences'

export function useViewPreference(
  resource?: string,
  initialPreference?: ViewPreference
) {
  const router = useRouter()
  const onError = useCallback(
    () => toast.error('Could not save view preference'),
    []
  )
  const onSaved = useCallback(
    (operation: ViewPreferenceAction) => {
      if (operation === 'set-default' || operation === 'clear-default')
        router.refresh()
    },
    [router]
  )
  const onExternalChange = useCallback(() => router.refresh(), [router])
  return useViewPreferences({
    resource,
    initial: initialPreference,
    save: updateViewPreference,
    load: fetchViewPreference,
    onError,
    onSaved,
    onExternalChange,
  })
}

/** How a view menu outside a resource view reads and saves preferences. */
export function useViewPreferenceHost(): ViewPreferenceHost {
  const router = useRouter()
  const refresh = useCallback(() => router.refresh(), [router])
  return useMemo(
    () => ({
      savePreference: updateViewPreference,
      loadPreference: loadViewPreference,
      onPreferenceError: () => toast.error('Could not save view preference'),
      onPreferenceSaved: (operation) => {
        if (operation === 'set-default' || operation === 'clear-default')
          refresh()
      },
      onPreferenceExternalChange: refresh,
    }),
    [refresh]
  )
}

const loadViewPreference = (resource: string) =>
  fetchViewPreference(resource, new AbortController().signal)
