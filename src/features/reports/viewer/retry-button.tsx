'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { ActionButton } from '@/design-system/primitives/action-button'

export function RetryButton() {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <ActionButton
      variant="outline"
      size="sm"
      className="w-fit"
      busy={pending}
      onClick={() => start(() => router.refresh())}
    >
      Retry
    </ActionButton>
  )
}
