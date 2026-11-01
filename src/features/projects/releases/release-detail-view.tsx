'use client'

import Link from 'next/link'
import type { Release } from '@876/projects'

export interface ReleaseIssueSummary {
  id: string
  identifier: string
  title: string
  status: string
  priority: string
  assigneeUserId: string | null
  updatedAt: number
}

export interface ReleaseDevelopmentLinkSummary {
  id: string
  workItemId: string
  kind: string
  url: string
  label: string | null
  externalId: string
  state: string | null
  metadata: Record<string, unknown> | null
  updatedAt: number
}

function formatDate(unixSeconds: number | null): string {
  if (!unixSeconds) return '—'
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function ReleaseDetailView({
  projectId,
  release,
  issues,
  pullRequests,
  deployments,
}: {
  projectId: string
  release: Release
  issues: readonly ReleaseIssueSummary[]
  pullRequests: readonly ReleaseDevelopmentLinkSummary[]
  deployments: readonly ReleaseDevelopmentLinkSummary[]
}) {
  return (
    <div className="space-y-6">
      <div className="border-border-subtle bg-surface-raised rounded-lg border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-fg text-base font-semibold">
                {release.name}
              </h2>
              <span className="border-border-subtle text-fg-muted rounded-full border px-2 py-0.5 text-xs capitalize">
                {release.status}
              </span>
            </div>
            {release.description ? (
              <p className="text-fg-muted mt-1 text-sm">
                {release.description}
              </p>
            ) : null}
          </div>
          <div className="text-fg-muted flex items-center gap-4 text-xs">
            <span>Start: {formatDate(release.startDate)}</span>
            <span>Target: {formatDate(release.releaseDate)}</span>
            {release.releasedAt ? (
              <span>Released: {formatDate(release.releasedAt)}</span>
            ) : null}
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <h3 className="text-fg text-sm font-medium">
          Issues ({issues.length})
        </h3>
        {issues.length === 0 ? (
          <p className="text-fg-muted text-xs">
            No issues assigned to this release.
          </p>
        ) : (
          <div className="border-border-subtle divide-border-subtle divide-y rounded-lg border">
            {issues.map((issue) => (
              <div
                key={issue.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Link
                    href={`/projects/${encodeURIComponent(projectId)}/issues/${encodeURIComponent(issue.identifier)}`}
                    className="text-fg-muted font-mono text-xs hover:underline"
                  >
                    {issue.identifier}
                  </Link>
                  <Link
                    href={`/projects/${encodeURIComponent(projectId)}/issues/${encodeURIComponent(issue.identifier)}`}
                    className="text-fg truncate hover:underline"
                  >
                    {issue.title}
                  </Link>
                </div>
                <div className="text-fg-muted flex shrink-0 items-center gap-2 text-xs capitalize">
                  <span>{issue.status.replace(/_/g, ' ')}</span>
                  <span>·</span>
                  <span>{issue.priority}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-fg text-sm font-medium">
          Pull requests ({pullRequests.length})
        </h3>
        {pullRequests.length === 0 ? (
          <p className="text-fg-muted text-xs">
            No pull requests linked to issues in this release.
          </p>
        ) : (
          <div className="border-border-subtle divide-border-subtle divide-y rounded-lg border">
            {pullRequests.map((pr) => (
              <div
                key={pr.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <a
                  href={pr.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-fg truncate hover:underline"
                >
                  {pr.label ?? `#${pr.externalId}`}
                </a>
                <span className="text-fg-muted shrink-0 text-xs capitalize">
                  {pr.state ?? 'open'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-fg text-sm font-medium">
          Deployments ({deployments.length})
        </h3>
        {deployments.length === 0 ? (
          <p className="text-fg-muted text-xs">
            No deployments recorded for this release.
          </p>
        ) : (
          <div className="border-border-subtle divide-border-subtle divide-y rounded-lg border">
            {deployments.map((dep) => {
              const env =
                typeof dep.metadata?.environment === 'string'
                  ? dep.metadata.environment
                  : (dep.label ?? dep.externalId)
              const status =
                typeof dep.metadata?.status === 'string'
                  ? dep.metadata.status
                  : (dep.state ?? 'unknown')
              return (
                <div
                  key={dep.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                >
                  <a
                    href={dep.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-fg truncate hover:underline"
                  >
                    {env}
                  </a>
                  <span className="text-fg-muted shrink-0 text-xs capitalize">
                    {status}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
