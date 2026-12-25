'use client'

import { useState } from 'react'

import { RevisionDiff, type DiffableBody } from './revision-diff.js'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

export interface ConflictServerState {
  title: string
  /** Plan summary. */
  summary: string | null
  body: DiffableBody
  currentRevisionId: string
}

function isConflictDetails(value: unknown): value is {
  expectedRevisionId: string | null
  currentRevisionId: string | null
} {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    (typeof record.expectedRevisionId === 'string' ||
      record.expectedRevisionId === null) &&
    (typeof record.currentRevisionId === 'string' ||
      record.currentRevisionId === null)
  )
}

export function conflictDetailsOf(
  error: {
    code: string
    details?: unknown
  } | null
): {
  expectedRevisionId: string | null
  currentRevisionId: string | null
} | null {
  if (!error || error.code !== 'projects/plan-revision-conflict') return null
  if (!isConflictDetails(error.details)) return null
  return {
    expectedRevisionId: error.details.expectedRevisionId,
    currentRevisionId: error.details.currentRevisionId,
  }
}

/**
 * Stale-write recovery: the local draft is retained (see the draft
 * banner) while the writer deliberately reloads the latest server state,
 * compares both sides, or retries their own content against the current
 * server token. Nothing here auto-saves or silently replaces either side.
 */
export function ConflictPanel({
  expectedRevisionId,
  server,
  loading,
  yoursTitle,
  yours,
  pending,
  onReload,
  onMerge,
}: {
  expectedRevisionId: string | null
  server: ConflictServerState | null
  loading: boolean
  yoursTitle: string
  yours: DiffableBody
  pending: boolean
  onReload: () => void
  onMerge: () => void
}) {
  const [comparing, setComparing] = useState(false)
  return (
    <div
      role="alert"
      className="border-line bg-card text-small flex flex-col gap-2 rounded-[10px] border p-3"
      data-slot="conflict-panel"
    >
      <p className="text-fg font-medium">Someone else saved first.</p>
      <p className="text-fg-muted text-caption">
        Your save was based on revision{' '}
        <span className="font-mono break-all">
          {expectedRevisionId ?? 'unknown'}
        </span>
        , but the latest revision is{' '}
        <span className="font-mono break-all">
          {server?.currentRevisionId ?? 'loading…'}
        </span>
        . Your edits are kept as a local draft.
      </p>
      {titleChanged(yoursTitle, server?.title) ? (
        <p className="text-fg-muted text-caption">
          Title differs: yours “{yoursTitle}” vs latest “{server?.title ?? ''}”.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={loading || !server}
          onClick={() => setComparing((value) => !value)}
          aria-expanded={comparing}
        >
          {comparing ? 'Hide comparison' : 'Compare'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          loading={loading}
          disabled={!server || pending}
          onClick={onReload}
        >
          Reload latest into the form
        </Button>
        <ActionButton
          type="button"
          size="sm"
          busy={pending}
          disabled={loading || !server}
          onClick={onMerge}
        >
          Keep mine and retry with the latest token
        </ActionButton>
      </div>
      <p className="text-fg-muted text-caption">
        Retrying saves your content over the latest revision. Reloading shows
        the latest content; your draft stays restorable from the banner.
      </p>
      {comparing && server ? (
        <div className="border-line border-t pt-2">
          <RevisionDiff before={server.body} after={yours} />
        </div>
      ) : null}
    </div>
  )
}

function titleChanged(yours: string, server: string | undefined): boolean {
  return server !== undefined && yours.trim() !== server.trim()
}
