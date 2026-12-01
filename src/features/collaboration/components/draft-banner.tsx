'use client'

import type { PlanDraft } from '../drafts.js'

import type { DraftStatus } from './use-draft.js'
import { Card, CardContent } from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'

function formatTime(savedAt: number): string {
  return new Date(savedAt).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Explicit draft recovery plus the local save-state line. Drafts restore
 * only through the Restore action and clear only on confirmed success or
 * deliberate discard.
 */
export function DraftBanner({
  draft,
  stale,
  status,
  error,
  savedAt,
  onRestore,
  onDiscard,
}: {
  draft: PlanDraft | null
  stale: boolean
  status: DraftStatus
  error: string | null
  savedAt: number | null
  onRestore: () => void
  onDiscard: () => void
}) {
  return (
    <div className="flex flex-col gap-2">
      {draft ? (
        <Card>
          <CardContent>
            <div role="status" data-slot="draft-recovery">
              <p className="text-fg text-small font-medium">
                Unsaved draft from {formatTime(draft.savedAt)}
                {stale ? ' (based on an older revision)' : ''}
              </p>
              <p className="text-fg-muted text-caption mt-1">
                {stale
                  ? 'The page moved on since this draft was kept. Restoring applies your draft text with the current revision token.'
                  : 'Restoring replaces the current form contents with the draft.'}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button type="button" size="sm" onClick={onRestore}>
                  Restore draft
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={onDiscard}
                >
                  Discard draft
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {status === 'error' && error ? (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      ) : null}
      {status === 'saved' && savedAt ? (
        <p className="text-fg-muted text-caption">
          Draft kept locally · {formatTime(savedAt)}
        </p>
      ) : null}
    </div>
  )
}
