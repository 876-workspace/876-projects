import { formatDay } from '@/features/finance/format-money'
import { RUN_STATUS_LABELS } from '@/features/automation/labels'
import type { AutomationRun } from '@/features/automation/types'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Badge } from '@/design-system/primitives/badge'

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000)
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${formatDay(timestamp)} ${hours}:${minutes} UTC`
}

function statusTone(status: AutomationRun['status']) {
  if (status === 'failed') return 'negative' as const
  if (status === 'succeeded') return 'positive' as const
  return 'warning' as const
}

/** Projects-owned automation run history table. */
export function ProjectsAutomationRunTable({
  runs,
}: {
  runs: readonly AutomationRun[]
}) {
  const allSucceeded =
    runs.length >= 2 && runs.every((run) => run.status === 'succeeded')
  const colCount = allSucceeded ? 5 : 6
  return (
    <div>
      {allSucceeded ? (
        <p className="text-fg-muted text-caption border-divider px-card border-b py-2">
          All succeeded
        </p>
      ) : null}
      <Table>
        <TableCaption className="sr-only">Automation runs</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Rule</TableHead>
            {!allSucceeded ? <TableHead>Status</TableHead> : null}
            <TableHead>Error</TableHead>
            <TableHead>Attempt</TableHead>
            <TableHead>Started</TableHead>
            <TableHead>Finished</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={colCount}
                className="text-fg-muted py-12 text-center"
              >
                No automation runs yet
              </TableCell>
            </TableRow>
          ) : (
            runs.map((run) => (
              <TableRow key={run.id}>
                <TableCell className="text-fg text-caption font-mono">
                  {run.ruleId}
                </TableCell>
                {!allSucceeded ? (
                  <TableCell>
                    {run.status === 'succeeded' ? (
                      <span className="text-fg-muted text-small">
                        {RUN_STATUS_LABELS[run.status]}
                      </span>
                    ) : (
                      <Badge tone={statusTone(run.status)}>
                        {RUN_STATUS_LABELS[run.status]}
                      </Badge>
                    )}
                  </TableCell>
                ) : null}
                <TableCell>
                  {run.errorCode === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    <span className="text-fg-muted text-caption font-mono">
                      {run.errorCode}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-fg text-small text-right tabular-nums">
                  {run.attempt}
                </TableCell>
                <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                  {formatTime(run.startedAt)}
                </TableCell>
                <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                  {run.finishedAt === null ? (
                    <span>—</span>
                  ) : (
                    formatTime(run.finishedAt)
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
