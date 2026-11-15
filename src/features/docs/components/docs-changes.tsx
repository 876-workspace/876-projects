import Link from 'next/link'
import type { DocsChanges } from '@876/projects/contracts'
import { docsPageHref } from '@/features/docs/docs-tree'
import { formatDate } from '@/features/projects/format-date'
import type { ShippedState } from '@/features/projects/releases/release-helpers'
import { ReleaseShippedPill } from '@/features/projects/releases/release-shipped-pill'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

/** What each completed Run changed, newest first. Everything shown was written by a worker or recorded by 876. */
export function DocsChangesView({
  data,
  projectId,
  releaseStateByRunId = {},
}: {
  data: DocsChanges
  projectId: string
  releaseStateByRunId?: Record<string, ShippedState>
}) {
  const projectBase = `/projects/${encodeURIComponent(projectId)}`
  return (
    <ul className="divide-line divide-y">
      {data.entries.map((entry) => (
        <li key={entry.runId} className="space-y-2 py-4">
          <p className="text-small">
            <span className="text-fg-muted">
              {formatDate(entry.completedAt)}
            </span>{' '}
            ·{' '}
            <Link
              className={linkClass}
              href={`/runs/${encodeURIComponent(entry.runId)}`}
            >
              {entry.runTitle}
            </Link>
            {entry.issueIdentifier ? <> · {entry.issueIdentifier}</> : null}
            {releaseStateByRunId[entry.runId] ? (
              <>
                {' '}
                <ReleaseShippedPill
                  state={releaseStateByRunId[entry.runId]}
                  surface="docs"
                />
              </>
            ) : null}
          </p>
          {entry.outcome ? (
            <p className="text-fg text-small">{entry.outcome}</p>
          ) : null}
          {entry.howItWorks ? (
            <div>
              <h3 className="text-fg text-sm font-medium">How it works now</h3>
              <p className="text-fg text-small whitespace-pre-wrap">
                {entry.howItWorks}
              </p>
            </div>
          ) : null}
          {entry.pages.length ? (
            <ul className="text-small flex flex-wrap gap-x-4 gap-y-1">
              {entry.pages.map((page) => (
                <li key={page.unitKey}>
                  <Link
                    className={linkClass}
                    href={docsPageHref(`${projectBase}/docs`, page.unitKey)}
                  >
                    {page.title}
                  </Link>{' '}
                  <span className="text-fg-muted">{page.change}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {entry.decisions.length ? (
            <ul className="text-small flex flex-wrap gap-x-4 gap-y-1">
              {entry.decisions.map((decision) => (
                <li key={decision.id}>
                  <Link
                    className={linkClass}
                    href={`${projectBase}/decisions/${encodeURIComponent(decision.id)}`}
                  >
                    {decision.displayId ?? decision.id} {decision.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
