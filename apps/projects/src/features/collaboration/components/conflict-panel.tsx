'use client'

import { useState } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'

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
      className="border-line bg-surface flex flex-col gap-2 rounded-[10px] border p-3 text-[12.5px]"
      data-slot="conflict-panel"
    >
      <p className="text-fg font-medium">Someone else saved first.</p>
      <p className="text-fg-muted text-[11.5px]">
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
        <p className="text-fg-muted text-[11.5px]">
          Title differs: yours “{yoursTitle}” vs latest “{server?.title ?? ''}”.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        <ProjectsButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={loading || !server}
          onClick={() => setComparing((value) => !value)}
          aria-expanded={comparing}
        >
          {comparing ? 'Hide comparison' : 'Compare'}
        </ProjectsButton>
        <ProjectsButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={loading || !server || pending}
          onClick={onReload}
        >
          {loading ? 'Loading latest…' : 'Reload latest into the form'}
        </ProjectsButton>
        <ProjectsButton
          type="button"
          size="sm"
          disabled={loading || !server || pending}
          onClick={onMerge}
        >
          Keep mine and retry with the latest token
        </ProjectsButton>
      </div>
      <p className="text-fg-muted text-[11.5px]">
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
