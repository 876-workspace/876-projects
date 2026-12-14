'use client'

import { useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  useViewPreferences,
  type ViewPreferenceAction,
} from '@/lib/personalization/react'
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
