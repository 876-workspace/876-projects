'use client'

import { useMemo, useState } from 'react'
import {
  diffBriefRevisions,
  type BriefRevision,
} from '@876/projects/contracts'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { formatDate } from '@/features/projects/format-date'

export type BriefRevisionDiffProps = {
  revisions: BriefRevision[]
  attemptsByRevisionId?: Record<string, number[]>
  loadError?: string
}

export function BriefRevisionDiff({
  revisions,
  attemptsByRevisionId = {},
  loadError,
}: BriefRevisionDiffProps) {
  const orderedAsc = useMemo(
    () => [...revisions].sort((a, b) => a.revision - b.revision),
    [revisions]
  )
  const orderedDesc = useMemo(() => [...orderedAsc].reverse(), [orderedAsc])

  const defaultTo = orderedAsc.at(-1)?.revision ?? 1
  const defaultFrom =
    orderedAsc.length >= 2
      ? orderedAsc[orderedAsc.length - 2]!.revision
      : defaultTo

  const [fromRevision, setFromRevision] = useState<number>(defaultFrom)
  const [toRevision, setToRevision] = useState<number>(defaultTo)

  const fromRecord =
    orderedAsc.find((rev) => rev.revision === fromRevision) ?? orderedAsc[0]
  const toRecord =
    orderedAsc.find((rev) => rev.revision === toRevision) ?? orderedAsc.at(-1)

  const diff = useMemo(() => {
    if (!fromRecord || !toRecord || fromRecord.revision === toRecord.revision) {
      return null
    }
    return diffBriefRevisions(fromRecord, toRecord)
  }, [fromRecord, toRecord])

  if (orderedAsc.length === 0) {
    return (
      <ProjectsCard className="p-4">
        {loadError ? (
          <p role="alert" className="text-bad text-small">
            {loadError}
          </p>
        ) : (
          <p className="text-fg-muted text-small">No revisions recorded.</p>
        )}
      </ProjectsCard>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ProjectsCard className="p-4">
        <ol
          aria-label="Revision history"
          className="divide-line flex flex-col divide-y"
        >
          {orderedDesc.map((rev) => {
            const attemptNums = attemptsByRevisionId[rev.id] ?? []
            return (
              <li
                key={rev.id}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                  <span className="border-line text-fg rounded-control border px-1.5 py-0.5 font-mono text-xs font-medium">
                    r{rev.revision}
                  </span>
                  <span className="text-fg text-small font-medium break-words">
                    {rev.title}
                  </span>
                  {rev.note ? (
                    <span className="text-fg-muted text-small break-words">
                      — {rev.note}
                    </span>
                  ) : null}
                  {attemptNums.length > 0 ? (
                    <span className="text-fg-muted text-caption">
                      · Attempt{attemptNums.length > 1 ? 's' : ''}{' '}
                      {attemptNums.map((n) => `#${n}`).join(', ')}
                    </span>
                  ) : null}
                </div>
                <span className="text-fg-muted text-caption shrink-0">
                  {formatDate(rev.createdAt)}
                  {rev.authorExecutionId
                    ? ' · agent'
                    : rev.authorUserId
                      ? ' · person'
                      : ''}
                </span>
              </li>
            )
          })}
        </ol>
      </ProjectsCard>

      {orderedAsc.length >= 2 ? (
        <ProjectsCard className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-caption text-fg-muted flex items-center gap-2">
              <span>Compare</span>
              <select
                aria-label="From revision"
                value={fromRecord?.revision ?? defaultFrom}
                onChange={(event) =>
                  setFromRevision(Number(event.target.value))
                }
                className="border-line bg-surface text-fg rounded-control border px-2 py-1 text-xs"
              >
                {orderedAsc.map((rev) => (
                  <option key={rev.id} value={rev.revision}>
                    r{rev.revision}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-caption text-fg-muted flex items-center gap-2">
              <span>to</span>
              <select
                aria-label="To revision"
                value={toRecord?.revision ?? defaultTo}
                onChange={(event) => setToRevision(Number(event.target.value))}
                className="border-line bg-surface text-fg rounded-control border px-2 py-1 text-xs"
              >
                {orderedAsc.map((rev) => (
                  <option key={rev.id} value={rev.revision}>
                    r{rev.revision}
                  </option>
                ))}
              </select>
            </label>
            {diff ? (
              <span className="text-fg-muted text-caption">{diff.summary}</span>
            ) : (
              <span className="text-fg-muted text-caption">
                Select two different revisions to compare.
              </span>
            )}
          </div>

          {diff ? (
            <div className="flex flex-col gap-3">
              {diff.title ? (
                <div className="text-small">
                  <span className="text-fg-muted font-medium">Title: </span>
                  <span className="text-bad line-through">
                    {diff.title.from}
                  </span>{' '}
                  <span className="text-good">{diff.title.to}</span>
                </div>
              ) : null}

              {diff.objective ? (
                <div className="text-small">
                  <span className="text-fg-muted font-medium">Objective: </span>
                  <span className="text-bad line-through">
                    {diff.objective.from ?? '(none)'}
                  </span>{' '}
                  <span className="text-good">
                    {diff.objective.to ?? '(none)'}
                  </span>
                </div>
              ) : null}

              {diff.scopePaths ? (
                <div className="text-small flex flex-wrap gap-2">
                  <span className="text-fg-muted font-medium">Scope:</span>
                  {diff.scopePaths.removed.map((path) => (
                    <code
                      key={`scope-rm-${path}`}
                      className="text-bad text-xs line-through"
                    >
                      -{path}
                    </code>
                  ))}
                  {diff.scopePaths.added.map((path) => (
                    <code key={`scope-add-${path}`} className="text-good text-xs">
                      +{path}
                    </code>
                  ))}
                </div>
              ) : null}

              {diff.forbiddenPaths ? (
                <div className="text-small flex flex-wrap gap-2">
                  <span className="text-fg-muted font-medium">Forbidden:</span>
                  {diff.forbiddenPaths.removed.map((path) => (
                    <code
                      key={`forbid-rm-${path}`}
                      className="text-bad text-xs line-through"
                    >
                      -{path}
                    </code>
                  ))}
                  {diff.forbiddenPaths.added.map((path) => (
                    <code
                      key={`forbid-add-${path}`}
                      className="text-good text-xs"
                    >
                      +{path}
                    </code>
                  ))}
                </div>
              ) : null}

              {diff.fieldsChanged.includes('bodyMarkdown') ? (
                <pre
                  aria-label="Revision body diff"
                  className="border-line bg-surface-subtle max-h-96 overflow-auto rounded-control border p-3 font-mono text-xs leading-5"
                >
                  {diff.bodyLines.map((line, index) => (
                    <div
                      key={index}
                      className={
                        line.type === 'added'
                          ? 'text-good'
                          : line.type === 'removed'
                            ? 'text-bad'
                            : 'text-fg-muted'
                      }
                    >
                      {line.type === 'added'
                        ? `+ ${line.text}`
                        : line.type === 'removed'
                          ? `- ${line.text}`
                          : `  ${line.text}`}
                    </div>
                  ))}
                </pre>
              ) : null}
            </div>
          ) : null}
        </ProjectsCard>
      ) : null}
    </div>
  )
}
