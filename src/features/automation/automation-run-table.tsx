import { Badge } from '@/components/ui/components/badge'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/components/empty'
import { ClockIcon } from '@/components/ui/icons'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'

import { formatDay } from '../finance/format-money.js'
import { RUN_STATUS_LABELS } from './labels.js'
import type { AutomationRun } from './types.js'

export type AutomationRunTableProps = {
  runs: readonly AutomationRun[]
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp * 1000)
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${formatDay(timestamp)} ${hours}:${minutes} UTC`
}

function statusVariant(
  status: AutomationRun['status']
): 'success' | 'destructive' | 'secondary' {
  if (status === 'succeeded') return 'success'
  if (status === 'failed') return 'destructive'
  return 'secondary'
}

export function AutomationRunTable({ runs }: AutomationRunTableProps) {
  return (
    <div className="ds-card w-full overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Rule</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Error</TableHead>
            <TableHead className="text-right">Attempt</TableHead>
            <TableHead>Started</TableHead>
            <TableHead>Finished</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="p-0">
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ClockIcon className="size-6" />
                    </EmptyMedia>
                    <EmptyTitle>No automation runs yet</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            runs.map((run) => (
              <TableRow key={run.id} className="transition-colors">
                <TableCell className="font-mono text-xs">
                  {run.ruleId}
                </TableCell>
                <TableCell>
                  {run.status === 'succeeded' ? (
                    <span className="text-fg-muted text-small">
                      {RUN_STATUS_LABELS[run.status]}
                    </span>
                  ) : (
                    <Badge variant={statusVariant(run.status)}>
                      {RUN_STATUS_LABELS[run.status]}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  {run.errorCode === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    <span className="text-muted-foreground font-mono text-xs">
                      {run.errorCode}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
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
