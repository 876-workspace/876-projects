import type { ReactNode } from 'react'
import type { EngagementChangelogResponse } from '@876/projects/customers'
import { formatApprovalDecision, formatUnixDay } from './constants.js'

export type ClientChangelogViewProps = {
  changelog: EngagementChangelogResponse
}

function safePreviewUrl(url: string | null): string | null {
  if (!url) return null
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null
}

export function ClientChangelogView({
  changelog,
}: ClientChangelogViewProps): ReactNode {
  return (
    <section
      className="bg-card space-y-4 rounded-lg border p-5"
      data-testid="client-changelog-view"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Client changelog preview</h3>
          <p className="text-muted-foreground text-xs">
            {changelog.engagementKey} · {changelog.engagementName} ·{' '}
            {changelog.totalCount} accepted deliverable
            {changelog.totalCount === 1 ? '' : 's'}
          </p>
        </div>
        <span className="text-muted-foreground text-xs">
          Generated {formatUnixDay(changelog.generatedAt)}
        </span>
      </div>

      <p
        className="bg-muted/20 text-muted-foreground rounded-md border p-3 text-xs"
        data-testid="changelog-security-notice"
      >
        Internal Customers view generated from accepted deliverables only.
        Credential vault pointers and restricted internal documents are
        excluded.
      </p>

      {changelog.entries.length === 0 ? (
        <p
          className="text-muted-foreground text-sm"
          data-testid="changelog-empty-state"
        >
          No accepted deliverables recorded for this engagement yet.
        </p>
      ) : (
        <div className="space-y-3" data-testid="changelog-entries-list">
          {changelog.entries.map((entry) => {
            const safeUrl = safePreviewUrl(entry.previewUrl)
            return (
              <article
                key={entry.deliverableId}
                className="bg-background space-y-2 rounded-md border p-4"
                data-testid={`changelog-entry-${entry.deliverableId}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold">{entry.name}</h4>
                    {entry.description ? (
                      <p className="text-muted-foreground text-xs">
                        {entry.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {entry.approvalDecision ? (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                        {formatApprovalDecision(entry.approvalDecision)}
                      </span>
                    ) : null}
                    <span className="text-muted-foreground">
                      Accepted {formatUnixDay(entry.acceptedAt)}
                    </span>
                  </div>
                </div>

                {entry.approvalExceptions ? (
                  <p
                    className="rounded border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200"
                    data-testid={`changelog-exceptions-${entry.deliverableId}`}
                  >
                    <strong>Conditional exceptions:</strong>{' '}
                    {entry.approvalExceptions}
                  </p>
                ) : null}

                <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {entry.release ? (
                    <span>
                      Release: <strong>{entry.release.name}</strong> (
                      {entry.release.status}
                      {entry.release.releasedAt !== null
                        ? ` · ${formatUnixDay(entry.release.releasedAt)}`
                        : entry.release.releaseDate !== null
                          ? ` · ${formatUnixDay(entry.release.releaseDate)}`
                          : ''}
                      )
                    </span>
                  ) : null}
                  {entry.goal ? (
                    <span>
                      Goal: <strong>{entry.goal.name}</strong>
                    </span>
                  ) : null}
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-primary hover:underline"
                    >
                      Preview release
                    </a>
                  ) : null}
                </div>

                {entry.issues.length > 0 ? (
                  <div className="border-t pt-2">
                    <p className="text-muted-foreground text-xs font-medium">
                      Linked issues ({entry.issues.length})
                    </p>
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {entry.issues.map((issue) => (
                        <li key={issue.id}>
                          <code>{issue.identifier}</code> · {issue.title}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      )}

      {changelog.hasMore ? (
        <p className="text-muted-foreground text-xs">
          Showing {changelog.entries.length} of {changelog.totalCount} changelog
          entries.
        </p>
      ) : null}
    </section>
  )
}
