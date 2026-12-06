'use client'

import * as React from 'react'
import type {
  AiCatalogSourceStatus,
  AiCatalogSyncRun,
} from '@876/projects/contracts'
import { formatUtcDate } from '@/ai/catalog/format'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'

const STALE_SYNC_THRESHOLD_SECONDS = 6 * 60 * 60

function formatUtcTimestamp(unixSeconds: number | null | undefined): string {
  if (unixSeconds === null || unixSeconds === undefined) return 'Never'
  const date = new Date(unixSeconds * 1000)
  if (Number.isNaN(date.getTime())) return 'Never'
  return `${formatUtcDate(unixSeconds)} ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} UTC`
}

function statusTone(
  status: string
): 'positive' | 'negative' | 'amber' | 'neutral' {
  if (status === 'succeeded') return 'positive'
  if (status === 'failed') return 'negative'
  if (status === 'running') return 'amber'
  return 'neutral'
}

export function isSourceSyncStale(
  source: Pick<AiCatalogSourceStatus, 'enabled' | 'lastSuccessfulSyncAt'>,
  nowSeconds: number
): boolean {
  if (!source.enabled) return false
  if (source.lastSuccessfulSyncAt === null) return false
  return nowSeconds - source.lastSuccessfulSyncAt > STALE_SYNC_THRESHOLD_SECONDS
}

export function CatalogSyncStatus({
  sources,
  runs,
  nowSeconds,
  heading = 'Sync status',
}: {
  sources: readonly AiCatalogSourceStatus[]
  runs: readonly AiCatalogSyncRun[]
  nowSeconds?: number
  heading?: string
}) {
  const [showNotModified, setShowNotModified] = React.useState(false)
  const referenceNow = nowSeconds ?? Math.floor(Date.now() / 1000)

  const staleSources = sources.filter((source) =>
    isSourceSyncStale(source, referenceNow)
  )
  const visibleRuns = runs.filter(
    (run) => showNotModified || !run.notModified
  )
  const notModifiedCount = runs.filter((run) => run.notModified).length

  return (
    <section aria-label={heading} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-fg text-base font-semibold">{heading}</h2>
      </div>

      {staleSources.map((source) => (
        <Callout
          key={source.key}
          tone="amber"
          role="status"
          label="Catalogue sync delayed"
        >
          {source.name} hasn&apos;t synced since{' '}
          {formatUtcTimestamp(source.lastSuccessfulSyncAt)}.
        </Callout>
      ))}

      <div className="grid gap-3 md:grid-cols-2">
        {sources.map((source) => {
          const lastRun = source.lastRun
          return (
            <Card key={source.key}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">{source.name}</CardTitle>
                  <Badge tone={source.enabled ? 'positive' : 'neutral'}>
                    {source.enabled ? 'Enabled' : 'Disabled'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-xs">
                <dl className="text-fg-muted grid grid-cols-2 gap-x-4 gap-y-1.5">
                  <div>
                    <dt className="text-fg-faint">Last check</dt>
                    <dd className="text-fg tabular-nums">
                      {formatUtcTimestamp(source.lastCheckedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-fg-faint">Last success</dt>
                    <dd className="text-fg tabular-nums">
                      {formatUtcTimestamp(source.lastSuccessfulSyncAt)}
                    </dd>
                  </div>
                </dl>

                {lastRun ? (
                  <div className="border-line flex flex-col gap-1 border-t pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-fg-muted">Last run</span>
                      <Badge tone={statusTone(lastRun.status)}>
                        {lastRun.notModified ? 'Not modified' : lastRun.status}
                      </Badge>
                    </div>
                    {!lastRun.notModified ? (
                      <div className="text-fg-muted flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                        <span>Seen: {lastRun.entitiesSeen}</span>
                        <span>Created: {lastRun.entitiesCreated}</span>
                        <span>Updated: {lastRun.entitiesUpdated}</span>
                        <span>Unchanged: {lastRun.entitiesUnchanged}</span>
                        {lastRun.entitiesSkippedByPrecedence > 0 ? (
                          <span>
                            Skipped: {lastRun.entitiesSkippedByPrecedence}
                          </span>
                        ) : null}
                        {lastRun.conflicts > 0 ? (
                          <span>Conflicts: {lastRun.conflicts}</span>
                        ) : null}
                        {lastRun.failures > 0 ? (
                          <span>Failures: {lastRun.failures}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-fg-muted border-line border-t pt-2">
                    No sync runs recorded yet.
                  </p>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm">Recent sync runs</CardTitle>
            {notModifiedCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setShowNotModified((prev) => !prev)}
              >
                {showNotModified
                  ? `Hide ${notModifiedCount} not modified`
                  : `Show ${notModifiedCount} not modified`}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {visibleRuns.length === 0 ? (
            <p className="text-fg-muted text-sm">
              {notModifiedCount > 0
                ? 'All recent runs were not modified.'
                : 'No sync runs recorded.'}
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {visibleRuns.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-col gap-1.5 py-2.5 text-xs first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-fg font-medium">
                        {run.sourceKey}
                      </span>
                      <Badge tone={statusTone(run.status)}>
                        {run.notModified ? 'Not modified' : run.status}
                      </Badge>
                      <span className="text-fg-muted tabular-nums">
                        {formatUtcTimestamp(run.startedAt)}
                      </span>
                    </div>
                    <div className="text-fg-muted flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                      <span>Seen {run.entitiesSeen}</span>
                      <span>Created {run.entitiesCreated}</span>
                      <span>Updated {run.entitiesUpdated}</span>
                      {run.conflicts > 0 ? (
                        <span>Conflicts {run.conflicts}</span>
                      ) : null}
                      {run.failures > 0 ? (
                        <span>Failures {run.failures}</span>
                      ) : null}
                    </div>
                  </div>
                  {run.errorSummary && !run.notModified ? (
                    <details className="text-fg-muted">
                      <summary className="text-fg cursor-pointer font-medium">
                        Error summary
                      </summary>
                      <pre className="bg-filled mt-1 overflow-x-auto rounded p-2 font-mono text-xs whitespace-pre-wrap">
                        {run.errorSummary}
                      </pre>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
