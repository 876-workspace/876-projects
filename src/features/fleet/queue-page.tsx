'use client'

import type { ExecutionBoard } from '@876/projects/contracts'
import Link from 'next/link'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { FleetBadge, type FleetTone } from './fleet-badge'
import { FLEET_REFRESH_MS, fetchBoard } from './fleet-data'
import { formatMb } from './fleet-model'
import {
  formatAge,
  queueRows,
  REQUEST_STATE_LABEL,
  waitText,
} from './fleet-view-model'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

const STATE_TONE: Partial<Record<string, FleetTone>> = {
  running: 'info',
  starting: 'info',
  reserved: 'info',
  recovering: 'warn',
  queued: 'warn',
  requested: 'warn',
  blocked: 'bad',
}

const refreshInterval = () => FLEET_REFRESH_MS

/** Every open execution request with its state and the reason it waits. */
export function QueuePage({
  initialBoard,
  initialError = false,
  generatedAt,
}: {
  initialBoard: ExecutionBoard
  initialError?: boolean
  generatedAt: number
}) {
  const live = useLiveSnapshot(
    initialBoard,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchBoard,
    refreshInterval
  )
  const rows = queueRows(live.data)
  return (
    <div className="@container space-y-4">
      {live.failed || live.authRequired ? (
        <Callout
          tone="negative"
          role="alert"
          label="The queue could not be refreshed"
        >
          Showing the last available requests.
        </Callout>
      ) : null}
      {rows.length === 0 ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Nothing is queued.</EmptyTitle>
                <EmptyDescription>
                  Requests appear here from the moment an orchestrator asks for
                  a worker until it ends.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <ul aria-label="Requests" className="divide-line divide-y">
              {rows.map((row) => {
                const wait = waitText(row)
                return (
                  <li
                    key={row.id}
                    data-testid="queue-row"
                    className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-3"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {row.issueIdentifier ? (
                        <Link
                          href={`/issues/${encodeURIComponent(row.issueIdentifier)}`}
                          className="text-fg font-mono hover:underline"
                        >
                          {row.issueIdentifier}
                        </Link>
                      ) : (
                        <span className="text-fg font-mono">{row.key}</span>
                      )}
                    </span>
                    <FleetBadge
                      tone={STATE_TONE[row.state] ?? 'neutral'}
                      live={row.state === 'running'}
                    >
                      {REQUEST_STATE_LABEL[row.state]}
                    </FleetBadge>
                    <p className="text-fg-muted w-full text-xs break-words">
                      {row.machineLabel}
                      {row.machineOnline ? '' : ' (offline)'}
                      {row.memoryMb ? ` · ${formatMb(row.memoryMb)}` : ''}
                      {` · orchestrator ${row.orchestratorId}`}
                      {` · ${formatAge(row.ageSeconds)}`}
                    </p>
                    {wait ? (
                      <p
                        data-testid="queue-reason"
                        className="text-fg w-full text-xs break-words"
                      >
                        Waiting: {wait}
                      </p>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
