'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { wikiClient } from '@/lib/client/collaboration'
import type { UiWikiRevision } from '@/types/collaboration'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { RevisionDiff, type DiffableBody } from './revision-diff'

function toDiffable(revision: UiWikiRevision): DiffableBody {
  return {
    contentFormat: revision.contentFormat,
    body: revision.bodyMarkdown,
    ...(revision.content !== undefined ? { content: revision.content } : {}),
  }
}

function formatDate(createdAt: number): string {
  return new Date(createdAt * 1000).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })
}

export function WikiRevisionList({
  projectId,
  pageRef,
  pageTitle,
  revisions,
  currentRevisionId,
}: {
  projectId: string
  pageRef: string
  pageTitle: string
  revisions: readonly UiWikiRevision[]
  /** OCC token for restores; restores are disabled without it. */
  currentRevisionId: string | null
}) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [expandedId, setExpandedId] = useState<string | null>(null)

  if (revisions.length === 0) {
    return (
      <p
        data-slot="wiki-revision-list-empty"
        className="text-fg-muted py-12 text-center text-[12.5px]"
      >
        No revisions yet
      </p>
    )
  }

  async function restore(revisionId: string) {
    if (pendingId !== null || !currentRevisionId) return
    setPendingId(revisionId)
    setError(null)
    const result = await wikiClient.restore(projectId, pageRef, {
      revisionId,
      expectedRevisionId: currentRevisionId,
    })
    setPendingId(null)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/wiki-restore-failed',
          message: 'That revision could not be restored.',
        }
      )
      return
    }
    router.refresh()
  }

  return (
    <section
      aria-label={`Revisions of ${pageTitle}`}
      className="flex flex-col gap-2"
    >
      <h2 className="text-fg text-[13px] font-medium">Revisions</h2>
      {error ? (
        <ProjectsNotice
          title="The revision was not restored"
          description={error.message}
        />
      ) : null}
      <ul data-slot="wiki-revision-list" className="flex flex-col gap-2">
        {revisions.map((revision, index) => {
          const previous = revisions[index + 1] ?? null
          const expanded = expandedId === revision.id
          return (
            <li
              key={revision.id}
              data-slot="wiki-revision-list-item"
              className="border-line rounded-[10px] border px-4 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-fg text-[12.5px] font-medium">
                  Revision {revision.revision}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <ProjectsButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setExpandedId(expanded ? null : revision.id)}
                    aria-expanded={expanded}
                  >
                    {expanded
                      ? 'Hide changes'
                      : previous
                        ? `Compare with revision ${previous.revision}`
                        : 'Show content'}
                  </ProjectsButton>
                  <ProjectsButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pendingId !== null || !currentRevisionId}
                    title={
                      currentRevisionId
                        ? undefined
                        : 'Restore is unavailable without the current revision.'
                    }
                    onClick={() => restore(revision.id)}
                  >
                    {pendingId === revision.id
                      ? 'Restoring…'
                      : `Restore revision ${revision.revision}`}
                  </ProjectsButton>
                </div>
              </div>
              <p className="text-fg-muted mt-1 text-[11.5px]">
                {revision.authorLabel} · {formatDate(revision.createdAt)}
              </p>
              <p className="text-fg-muted mt-0.5 font-mono text-[11px] break-all">
                {revision.id}
              </p>
              {expanded ? (
                <div className="border-line mt-3 border-t pt-3">
                  {previous ? (
                    <RevisionDiff
                      before={toDiffable(previous)}
                      after={toDiffable(revision)}
                    />
                  ) : (
                    <RevisionDiff
                      before={{
                        contentFormat: 'markdown',
                        body: '',
                      }}
                      after={toDiffable(revision)}
                    />
                  )}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
