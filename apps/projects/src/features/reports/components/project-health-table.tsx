import Link from 'next/link'

import type {
  HealthReport,
  ProjectHealthRow,
} from '@876/projects-ui/reports/types'

import { StatusDot, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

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
  return (
    <ProjectsCard padding={false}>
      <ProjectsTable
        caption="Project health"
        columns={[
          { key: 'project', header: 'Project' },
          { key: 'health', header: 'Health' },
          { key: 'progress', header: 'Progress', className: 'text-right' },
          { key: 'overdue', header: 'Overdue', className: 'text-right' },
          { key: 'budget', header: 'Budget used', className: 'text-right' },
        ]}
      >
        {report.data.length === 0 ? (
          <ProjectsTableEmpty colSpan={5} title="No projects to report" />
        ) : (
          report.data.map((row) => (
            <tr key={row.projectId}>
              <td>
                <Link
                  className="focus-visible:outline-info text-fg rounded-sm text-[12.5px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={projectHref(projectHrefBase, row.projectId)}
                >
                  {row.name}
                </Link>
              </td>
              <td>
                <StatusDot tone={HEALTH_TONE[row.health]}>
                  {HEALTH_LABEL[row.health]}
                </StatusDot>
              </td>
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
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsCard>
  )
}
