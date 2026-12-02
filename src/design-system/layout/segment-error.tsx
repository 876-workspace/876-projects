'use client'

import { cn } from '@/lib/utils'
import { RefreshCw, TriangleAlertIcon } from '@/components/ui/icons'

import { Button } from '@/design-system/primitives/button'

export type SegmentErrorProps = {
  error: Error & { digest?: string }
  retry: () => void
  title?: string
  description?: string
}

/**
 * The content-area fallback an app's segment `error.tsx` renders.
 *
 * A Server Component that throws while rendering reaches the browser as the
 * opaque "Minified React error #441". Without a segment boundary it escalates
 * to `global-error`, which replaces the whole app — sidebar and all — for what
 * is usually one failed request. Mounted below the app's layout, this keeps
 * the shell in place and shows the digest, which is the only key that matches
 * the real message in the server logs.
 *
 * `retry` must be Next's `retry()`, not `reset()`: a server fetch failure only
 * recovers when the segment is fetched again.
 */
export function SegmentError({
  error,
  retry,
  title = 'Something went wrong',
  description = 'This page could not be loaded. It is usually a temporary problem — try again in a moment.',
}: SegmentErrorProps) {
  return (
    <div
      role="alert"
      data-console-ds=""
      className={cn(
        'flex min-h-[50dvh] flex-col items-center justify-center px-4 py-12 text-center'
      )}
    >
      <div className="bg-warn-soft mb-4 flex size-12 items-center justify-center rounded-full">
        <TriangleAlertIcon aria-hidden="true" className="text-warn-fg size-6" />
      </div>
      <h1 className="text-stat text-fg mb-2">{title}</h1>
      <p className="text-small text-fg-muted mb-6 max-w-sm">{description}</p>
      <Button size="sm" variant="default" onClick={() => retry()}>
        <RefreshCw aria-hidden="true" className="size-4" />
        Try again
      </Button>
      {error.digest ? (
        <p className="text-fg-faint text-caption mt-6 font-mono">
          Reference {error.digest}
        </p>
      ) : null}
    </div>
  )
}
