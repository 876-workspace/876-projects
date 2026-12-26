'use client'

import { workIssuesSchema } from '@876/projects/exhibits'
import { useEffect, useMemo, useState } from 'react'
import { toneForStateCategory } from '@/features/projects/status-tones'
import { WorkItemRow } from '@/components/patterns/work-item-row'
import { createReferenceResolver } from '@/lib/client/references'
import type { ResolvedReference } from '@/features/richdoc/references'
import { Spinner } from '@/components/ui/components/spinner'

type IssueState =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'resolved'; resolved: ResolvedReference }

export default function WorkIssuesExhibit({ data }: { data: unknown }) {
  const { issues } = useMemo(() => workIssuesSchema.parse(data), [data])
  const resolve = useMemo(() => createReferenceResolver(), [])
  const [records, setRecords] = useState<Record<string, IssueState>>(() =>
    Object.fromEntries(issues.map((i) => [i.id, { state: 'loading' }]))
  )

  useEffect(() => {
    let cancelled = false

    issues.forEach((issue) => {
      resolve('issue', issue.id)
        .then((res) => {
          if (cancelled) return
          if (res) {
            setRecords((prev) => ({
              ...prev,
              [issue.id]: { state: 'resolved', resolved: res },
            }))
          } else {
            setRecords((prev) => ({
              ...prev,
              [issue.id]: { state: 'unavailable' },
            }))
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRecords((prev) => ({
              ...prev,
              [issue.id]: { state: 'unavailable' },
            }))
          }
        })
    })

    return () => {
      cancelled = true
    }
  }, [issues, resolve])

  return (
    <div className="ex-work-issues w-full overflow-hidden">
      <ul className="divide-line border-line m-0 list-none divide-y rounded-md border p-0">
        {issues.map((issue) => {
          const item = records[issue.id] ?? { state: 'loading' }
          const url =
            item.state === 'resolved' && item.resolved.url
              ? item.resolved.url
              : `/issues/${encodeURIComponent(issue.id)}`

          if (item.state === 'loading') {
            return (
              <li
                key={issue.id}
                className="p-3"
                data-testid={`work-issue-${issue.id}`}
              >
                <WorkItemRow
                  icon={
                    <span
                      className="bg-fg-muted/40 size-2 animate-pulse rounded-full"
                      aria-label="Loading"
                    />
                  }
                  title={
                    <span className="text-fg-muted text-small">
                      {issue.label}
                    </span>
                  }
                  metadata={
                    <span className="text-caption text-fg-muted">
                      <Spinner />
                    </span>
                  }
                />
              </li>
            )
          }

          if (item.state === 'unavailable') {
            return (
              <li
                key={issue.id}
                className="p-3"
                data-testid={`work-issue-${issue.id}`}
                data-state="unavailable"
              >
                <WorkItemRow
                  icon={
                    <span
                      data-tone="neutral"
                      role="img"
                      aria-label="Unavailable"
                      title="Unavailable"
                      className="size-1.5 shrink-0 rounded-full bg-(--tone)"
                    />
                  }
                  title={
                    <a
                      href={url}
                      className="text-fg text-small focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
                    >
                      {issue.label}
                    </a>
                  }
                  metadata={
                    <span className="text-caption text-bad font-medium">
                      Unavailable
                    </span>
                  }
                />
              </li>
            )
          }

          const { resolved } = item
          const titleText =
            resolved.identifier &&
            resolved.title.startsWith(resolved.identifier + ' · ')
              ? resolved.title.slice(resolved.identifier.length + 3)
              : resolved.title

          return (
            <li
              key={issue.id}
              className="p-3"
              data-testid={`work-issue-${issue.id}`}
              data-state="resolved"
            >
              <WorkItemRow
                icon={
                  <span
                    data-tone={toneForStateCategory(resolved.status)}
                    role={resolved.status ? 'img' : undefined}
                    aria-label={resolved.status}
                    title={resolved.status}
                    className="size-1.5 shrink-0 rounded-full bg-(--tone)"
                  />
                }
                title={
                  <a
                    href={url}
                    className="text-fg text-small focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
                  >
                    {resolved.identifier ? `${resolved.identifier} · ` : ''}
                    {titleText}
                  </a>
                }
                metadata={
                  <span className="text-caption text-fg-muted flex flex-wrap items-center gap-2">
                    {resolved.status ? <span>{resolved.status}</span> : null}
                    {resolved.assignee ? (
                      <span>Assignee: {resolved.assignee}</span>
                    ) : null}
                  </span>
                }
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
