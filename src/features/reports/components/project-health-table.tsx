import Link from 'next/link'

import type {
  HealthReport,
  ProjectHealthRow,
} from '@/features/reports/types'

import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { RecordTableRow } from '@/components/patterns/record-table-row'

export type ProjectHealthTableProps = {
  report: HealthReport
  projectHrefBase: string
}

function projectHref(projectHrefBase: string, projectId: string): string {
  return `${projectHrefBase.replace(/\/$/, '')}/${encodeURIComponent(projectId)}`
}

const HEALTH_TONE: Record<ProjectHealthRow['health'], StatusTone> = {
  'on-track': 'positive',
  'at-risk': 'warning',
  'off-track': 'negative',
  unknown: 'neutral',
}

const HEALTH_LABEL: Record<ProjectHealthRow['health'], string> = {
  'on-track': 'On track',
  'at-risk': 'At risk',
  'off-track': 'Off track',
  unknown: 'Unknown',
}

function PercentCell({
  value,
  flagged = false,
}: {
  value: number | null
  flagged?: boolean
}) {
  return (
    <TableCell className="text-right tabular-nums">
      {value === null ? (
        <span className="text-fg-muted">—</span>
      ) : (
        <span className={flagged ? 'text-bad font-medium' : undefined}>
          {`${Math.round(value)}%`}
        </span>
      )}
    </TableCell>
  )
}

export function ProjectHealthTable({
  report,
  projectHrefBase,
}: ProjectHealthTableProps) {
  const uniqueHealth = new Set(report.data.map((row) => row.health))
  const foldHealth = report.data.length >= 2 && uniqueHealth.size === 1
  const columns = [
    { key: 'project', header: 'Project' },
    ...(!foldHealth ? [{ key: 'health', header: 'Health' }] : []),
    { key: 'progress', header: 'Progress', className: 'text-right' },
    { key: 'overdue', header: 'Overdue', className: 'text-right' },
    { key: 'budget', header: 'Budget used', className: 'text-right' },
  ]
  return (
    <div>
      {foldHealth && report.data[0] ? (
        <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
          All {HEALTH_LABEL[report.data[0].health]}
        </p>
      ) : null}
      <Table>
        <TableCaption className="sr-only">Project health</TableCaption>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.key} className={column.className}>
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.data.length === 0 ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-8">
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No projects to report</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            report.data.map((row) => {
              const href = projectHref(projectHrefBase, row.projectId)
              const isException =
                row.health === 'at-risk' || row.health === 'off-track'
              return (
                <RecordTableRow key={row.projectId} href={href}>
                  <TableCell>
                    <Link
                      className="focus-visible:outline-info text-fg text-body rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      href={href}
                    >
                      {row.name}
                    </Link>
                  </TableCell>
                  {!foldHealth ? (
                    <TableCell>
                      {isException ? (
                        <Badge tone={HEALTH_TONE[row.health]}>
                          {HEALTH_LABEL[row.health]}
                        </Badge>
                      ) : (
                        <span className="text-fg-muted text-small">
                          {HEALTH_LABEL[row.health]}
                        </span>
                      )}
                    </TableCell>
                  ) : null}
                  <PercentCell value={row.progressPercent} />
                  <TableCell className="text-right tabular-nums">
                    <span
                      className={
                        row.overdue > 0 ? 'text-bad font-medium' : undefined
                      }
                    >
                      {row.overdue}
                    </span>
                  </TableCell>
                  <PercentCell
                    value={row.budgetConsumedPercent}
                    flagged={
                      row.budgetConsumedPercent !== null &&
                      row.budgetConsumedPercent > 100
                    }
                  />
                </RecordTableRow>
              )
            })
          )}
        </TableBody>
      </Table>
    </div>
  )
}
