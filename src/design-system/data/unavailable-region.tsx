'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { RefreshCw } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'

/**
 * A compact unavailable state for one region of a page, such as a list whose
 * request failed. It names what is missing and offers Try again, which fetches
 * the page's server data again without a full reload.
 */
export function UnavailableRegion({ message }: { message: string }) {
  const router = useRouter()
  const [pending, run] = useTransition()
  return (
    <div
      role="status"
      data-slot="unavailable-region"
      className="border-line rounded-panel flex flex-wrap items-center justify-between gap-3 border px-4 py-3"
    >
      <p className="text-small text-fg-muted flex items-center gap-1.5">
        <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
        {message}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => run(() => router.refresh())}
      >
        {pending ? 'Trying again…' : 'Try again'}
      </Button>
    </div>
  )
}
