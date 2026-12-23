'use client'

import { Button } from '@/design-system/primitives/button'
import { Skeleton } from '@/design-system/data/skeleton'

/** What the sheet shows while there is no summary: placeholders, or why not. */
export function UsageSheetStatus({
  phase,
  offline,
  refreshing,
  onRetry,
}: {
  phase: 'loading' | 'failed'
  offline: boolean
  refreshing: boolean
  onRetry: () => void
}) {
  if (phase === 'loading')
    return (
      <div
        role="status"
        aria-label="Loading usage"
        data-testid="usage-sheet-loading"
        className="flex flex-col gap-3"
      >
        <Skeleton className="rounded-panel h-16 motion-reduce:animate-none" />
        <Skeleton className="rounded-panel h-40 motion-reduce:animate-none" />
        <Skeleton className="rounded-panel h-24 motion-reduce:animate-none" />
      </div>
    )
  return (
    <div
      role="status"
      data-testid="usage-sheet-failed"
      className="bg-raised rounded-panel text-body text-fg flex flex-col items-start gap-3 p-4"
    >
      <p>
        {offline
          ? 'You are offline. Usage loads when you reconnect.'
          : 'Usage could not be loaded.'}
      </p>
      {offline ? null : (
        <Button
          size="sm"
          variant="outline"
          disabled={refreshing}
          onClick={onRetry}
        >
          Retry
        </Button>
      )}
    </div>
  )
}
