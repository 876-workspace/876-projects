import Link from 'next/link'
import type { DocsWhy } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import type { ShippedState } from '@/features/projects/releases/release-helpers'
import { ReleaseShippedPill } from '@/features/projects/releases/release-shipped-pill'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export function DocsWhyPanel({
  data,
  projectId,
  moduleRef,
  releaseStateByRunId = {},
}: {
  data: DocsWhy
  projectId: string
  /** The module (software entity) this page describes; links back to its page. */
  moduleRef?: string
  releaseStateByRunId?: Record<string, ShippedState>
}) {
  const projectBase = `/projects/${encodeURIComponent(projectId)}`
  const decisionHref = (id: string) =>
    `${projectBase}/decisions/${encodeURIComponent(id)}`
  return (
    <section
      aria-label="Why it is this way"
      className="border-line mt-8 space-y-4 border-t pt-6"
    >
      <h2 className="text-fg text-base font-semibold">Why it is this way</h2>
      {moduleRef ? (
        <p className="text-small">
          <Link
            href={`${projectBase}/software/${encodeURIComponent(moduleRef)}`}
            className={linkClass}
          >
            Open the module page
          </Link>
        </p>
      ) : null}
      {data.decisions.length ? (
        <div className="space-y-2">
          <h3 className="text-fg text-sm font-medium">Decisions</h3>
          <ul className="text-small space-y-3">
            {data.decisions.map((decision) => (
              <li key={decision.id}>
                <Link
                  href={decisionHref(decision.id)}
                  className={[
                    linkClass,
                    decision.status === 'superseded' ? 'line-through' : '',
                  ].join(' ')}
                >
                  {decision.displayId ?? decision.id} {decision.title} ·{' '}
                  {decision.status}
                </Link>
                {decision.supersededBy ? (
                  <>
                    {' '}
                    ·{' '}
                    <Link
                      href={decisionHref(decision.supersededBy.id)}
                      className={linkClass}
                    >
                      {decision.supersededBy.displayId ??
                        decision.supersededBy.id}
                    </Link>
                  </>
                ) : null}
                {decision.background.length ? (
                  <div className="mt-2 pl-4">
                    <h4 className="text-fg-muted text-caption font-medium">
                      Background
                    </h4>
                    <ul className="mt-1 space-y-1">
                      {decision.background.map((document) => (
                        <li key={document.documentId}>
                          {document.planId ? (
                            <Link
                              className={linkClass}
                              href={`${projectBase}/plans/${encodeURIComponent(document.planId)}#${encodeURIComponent(document.documentId)}`}
                            >
                              {document.label}
                            </Link>
                          ) : (
                            <span className="text-fg-muted">
                              {document.label}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-fg-muted text-small">
          No decision is linked to this page yet.
        </p>
      )}
      {data.changedBy.length ? (
        <div className="space-y-2">
          <h3 className="text-fg text-sm font-medium">Changed by</h3>
          <ul className="text-small space-y-2">
            {data.changedBy.map((run) => (
              <li key={run.runId}>
                <Link
                  className={linkClass}
                  href={`/runs/${encodeURIComponent(run.runId)}`}
                >
                  {run.title}
                </Link>
                {run.completedAt !== null ? (
                  <> · {formatDate(run.completedAt)}</>
                ) : null}
                {run.issueIdentifier ? <> · {run.issueIdentifier}</> : null}
                {releaseStateByRunId[run.runId] ? (
                  <>
                    {' '}
                    <ReleaseShippedPill
                      state={releaseStateByRunId[run.runId]}
                      surface="docs"
                    />
                  </>
                ) : null}
                {run.hasWalkthrough ? (
                  <>
                    {' '}
                    ·{' '}
                    <Link
                      className={linkClass}
                      href={`/runs/${encodeURIComponent(run.runId)}?section=reports#reports`}
                    >
                      How it works now
                    </Link>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
