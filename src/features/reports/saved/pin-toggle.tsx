'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { Pin } from '@/components/ui/icons'
import { ActionButton } from '@/design-system/primitives/action-button'
import { cn } from '@/lib/utils'
import { reportRequest } from './request'

export type PinTarget =
  { type: 'report'; key: string } | { type: 'saved'; id: string }

export function PinToggle({
  target,
  pinned,
  name,
}: {
  target: PinTarget
  pinned: boolean
  name: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    setBusy(true)
    setError(null)
    const result = await reportRequest('/api/reports/pins', 'PUT', {
      ...target,
      pinned: !pinned,
    })
    setBusy(false)
    if (result.error !== null) setError(result.error)
    else router.refresh()
  }

  return (
    <span className="flex shrink-0 items-center gap-2">
      {error ? (
        <span role="alert" className="text-bad text-caption">
          {error}
        </span>
      ) : null}
      <ActionButton
        variant="ghost"
        size="icon-sm"
        aria-label={`Pin ${name}`}
        aria-pressed={pinned}
        title={pinned ? 'Unpin' : 'Pin'}
        busy={busy}
        onClick={toggle}
      >
        <Pin className={cn('size-4', pinned ? 'text-fg' : 'text-fg-faint')} />
      </ActionButton>
    </span>
  )
}
