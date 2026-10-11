'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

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
    <div className="flex flex-col gap-2">
      {draft ? (
        <ProjectsCard>
          <div role="status" data-slot="draft-recovery">
            <p className="text-fg text-[12.5px] font-medium">
              Unsaved draft from {formatTime(draft.savedAt)}
              {stale ? ' (based on an older revision)' : ''}
            </p>
            <p className="text-fg-muted mt-1 text-[11.5px]">
              {stale
                ? 'The page moved on since this draft was kept. Restoring applies your draft text with the current revision token.'
                : 'Restoring replaces the current form contents with the draft.'}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <ProjectsButton
                type="button"
                size="sm"
                onClick={onRestore}
              >
                Restore draft
              </ProjectsButton>
              <ProjectsButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={onDiscard}
              >
                Discard draft
              </ProjectsButton>
            </div>
          </div>
        </ProjectsCard>
      ) : null}
      {status === 'error' && error ? (
        <p role="alert" className="text-bad text-[11.5px]">
          {error}
        </p>
      ) : null}
      {status === 'saved' && savedAt ? (
        <p className="text-fg-muted text-[11.5px]">
          Draft kept locally · {formatTime(savedAt)}
        </p>
      ) : null}
    </div>
  )
}
