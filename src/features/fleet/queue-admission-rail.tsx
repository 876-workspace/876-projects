'use client'

import Link from 'next/link'

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'
import { formatMb } from './fleet-model'
import { formatAge, REQUEST_STATE_LABEL } from './fleet-view-model'
import type {
  AdmissionPolicyStep,
  OrderedQueueItem,
} from './queue-rota-model'

/**
 * Right rail for Fleet Queue modelled after f07.png:
 * 1. Numbered admission policy steps with live gate counts.
 * 2. Ordered queue list (running workers first, then next queued items in
 *    admission order with wait reasons).
 */
export function QueueAdmissionRail({
  admissionSteps,
  orderedRequests,
  nextQueuedCount,
}: {
  admissionSteps: readonly AdmissionPolicyStep[]
  orderedRequests: readonly OrderedQueueItem[]
  nextQueuedCount: number
}) {
  return (
    <aside aria-label="Admission order and queue" className="flex min-w-0 flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Admission order
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol aria-label="Admission policy steps" className="space-y-3">
            {admissionSteps.map((step) => {
              const active = step.waitingCount > 0
              return (
                <li
                  key={step.step}
                  data-testid="admission-step"
                  className="flex items-start gap-2.5"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'text-caption mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full font-medium tabular-nums',
                      active
                        ? 'bg-action text-action-fg'
                        : 'bg-filled text-fg-muted'
                    )}
                  >
                    {step.step}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-small text-fg font-medium">
                        {step.title}
                      </span>
                      {active ? (
                        <Badge variant="pill" tone="warning">
                          {step.waitingCount} waiting
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-caption text-fg-muted mt-0.5 leading-snug">
                      {step.detail}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle role="heading" aria-level={2}>
            Next in queue
          </CardTitle>
          {nextQueuedCount > 0 ? (
            <Badge variant="pill" tone="warning">
              {nextQueuedCount} waiting
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          {orderedRequests.length === 0 ? (
            <p className="text-small text-fg-muted">Nothing is queued.</p>
          ) : (
            <ul aria-label="Requests" className="divide-divider divide-y">
              {orderedRequests.map((row) => (
                <li
                  key={row.id}
                  data-testid="queue-row"
                  className="flex min-w-0 flex-col gap-1 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {row.queuePosition !== null ? (
                        <span className="bg-filled text-fg-muted text-caption inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-sm px-1 font-medium tabular-nums">
                          #{row.queuePosition}
                        </span>
                      ) : null}
                      <span className="min-w-0 truncate text-sm">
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
                    </div>
                    <Badge variant="pill" tone={row.stateTone}>
                      {REQUEST_STATE_LABEL[row.state]}
                    </Badge>
                  </div>

                  <p className="text-caption text-fg-muted break-words tabular-nums">
                    {row.machineLabel}
                    {row.machineOnline ? '' : ' (offline)'}
                    {row.memoryMb ? ` · ${formatMb(row.memoryMb)}` : ''}
                    {row.accountLabel ? ` · ${row.accountLabel}` : ''}
                    {` · orchestrator ${row.orchestratorId}`}
                    {` · ${formatAge(row.ageSeconds)}`}
                  </p>

                  {row.waitReason ? (
                    <p
                      data-testid="queue-reason"
                      className="text-caption text-fg break-words"
                    >
                      Waiting: {row.waitReason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </aside>
  )
}
