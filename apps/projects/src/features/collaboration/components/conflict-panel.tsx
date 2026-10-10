'use client'

import { Button } from '@876/ui/button'
import { useState } from 'react'

import { RevisionDiff, type DiffableBody } from './revision-diff'

export interface ConflictServerState {
  title: string
  /** Plan summary; wiki conflicts always carry null. */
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
  if (!error || error.code !== 'projects/wiki-revision-conflict') return null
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
      className="space-y-2 rounded-md border p-3 text-sm"
      data-slot="conflict-panel"
    >
      <p className="font-medium">Someone else saved first.</p>
      <p className="text-muted-foreground text-xs">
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
        <p className="text-muted-foreground text-xs">
          Title differs: yours “{yoursTitle}” vs latest “{server?.title ?? ''}”.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading || !server}
          onClick={() => setComparing((value) => !value)}
          aria-expanded={comparing}
        >
          {comparing ? 'Hide comparison' : 'Compare'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading || !server || pending}
          onClick={onReload}
        >
          {loading ? 'Loading latest…' : 'Reload latest into the form'}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={loading || !server || pending}
          onClick={onMerge}
        >
          Keep mine and retry with the latest token
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Retrying saves your content over the latest revision. Reloading shows
        the latest content; your draft stays restorable from the banner.
      </p>
      {comparing && server ? (
        <div className="border-t pt-2">
          <RevisionDiff before={server.body} after={yours} />
        </div>
      ) : null}
    </div>
  )
}

function titleChanged(yours: string, server: string | undefined): boolean {
  return server !== undefined && yours.trim() !== server.trim()
}
