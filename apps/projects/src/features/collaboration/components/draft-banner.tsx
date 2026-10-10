'use client'

import { Button } from '@876/ui/button'

import type { PlanWikiDraft } from '../drafts'

import type { DraftStatus } from './use-draft'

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
  draft: PlanWikiDraft | null
  stale: boolean
  status: DraftStatus
  error: string | null
  savedAt: number | null
  onRestore: () => void
  onDiscard: () => void
}) {
  return (
    <div className="space-y-2">
      {draft ? (
        <div
          role="status"
          className="rounded-md border p-3 text-sm"
          data-slot="draft-recovery"
        >
          <p className="font-medium">
            Unsaved draft from {formatTime(draft.savedAt)}
            {stale ? ' (based on an older revision)' : ''}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            {stale
              ? 'The page moved on since this draft was kept. Restoring applies your draft text with the current revision token.'
              : 'Restoring replaces the current form contents with the draft.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={onRestore}>
              Restore draft
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onDiscard}
            >
              Discard draft
            </Button>
          </div>
        </div>
      ) : null}
      {status === 'error' && error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
      {status === 'saved' && savedAt ? (
        <p className="text-muted-foreground text-xs">
          Draft kept locally · {formatTime(savedAt)}
        </p>
      ) : null}
    </div>
  )
}
