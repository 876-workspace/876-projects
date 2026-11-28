import Link from 'next/link'

import type {
  HealthReport,
  ProjectHealthRow,
} from '@/features/reports/types'

import { StatusChip, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'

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
    <td className="text-right tabular-nums">
      {value === null ? (
        <span className="text-fg-muted">—</span>
      ) : (
        <span className={flagged ? 'text-bad font-medium' : undefined}>
          {`${Math.round(value)}%`}
        </span>
      )}
    </td>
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
      <ProjectsTable caption="Project health" columns={columns}>
        {report.data.length === 0 ? (
          <ProjectsTableEmpty
            colSpan={columns.length}
            title="No projects to report"
          />
        ) : (
          report.data.map((row) => {
            const href = projectHref(projectHrefBase, row.projectId)
            const isException =
              row.health === 'at-risk' || row.health === 'off-track'
            return (
              <ProjectsTableRow key={row.projectId} href={href}>
                <td>
                  <Link
                    className="focus-visible:outline-info text-fg text-body rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={href}
                  >
                    {row.name}
                  </Link>
                </td>
                {!foldHealth ? (
                  <td>
                    {isException ? (
                      <StatusChip tone={HEALTH_TONE[row.health]}>
                        {HEALTH_LABEL[row.health]}
                      </StatusChip>
                    ) : (
                      <span className="text-fg-muted text-small">
                        {HEALTH_LABEL[row.health]}
                      </span>
                    )}
                  </td>
                ) : null}
                <PercentCell value={row.progressPercent} />
                <td className="text-right tabular-nums">
                  <span
                    className={
                      row.overdue > 0 ? 'text-bad font-medium' : undefined
                    }
                  >
                    {row.overdue}
                  </span>
                </td>
                <PercentCell
                  value={row.budgetConsumedPercent}
                  flagged={
                    row.budgetConsumedPercent !== null &&
                    row.budgetConsumedPercent > 100
                  }
                />
              </ProjectsTableRow>
            )
          })
        )}
      </ProjectsTable>
    </div>
  )
}
