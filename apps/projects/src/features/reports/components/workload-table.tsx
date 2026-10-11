import type { WorkloadReport } from '@876/projects-ui/reports/types'

import { formatDuration } from '@/features/reports/format-duration'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

export type WorkloadTableProps = {
  report: WorkloadReport
}

export function WorkloadTable({ report }: WorkloadTableProps) {
  return (
    <ProjectsCard padding={false}>
      <ProjectsTable
        caption="Workload by member"
        columns={[
          { key: 'member', header: 'Member' },
          { key: 'assigned', header: 'Assigned', className: 'text-right' },
          { key: 'planned', header: 'Planned', className: 'text-right' },
          { key: 'logged', header: 'Logged', className: 'text-right' },
          { key: 'capacity', header: 'Capacity', className: 'text-right' },
          {
            key: 'utilisation',
            header: 'Utilisation',
            className: 'text-right',
          },
        ]}
      >
        {report.data.length === 0 ? (
          <ProjectsTableEmpty colSpan={6} title="No assigned work" />
        ) : (
          report.data.map((row) => {
            const overCapacity =
              row.utilisationPercent !== null && row.utilisationPercent > 100

            return (
              <tr key={row.userId}>
                <td className="text-fg font-medium">{row.label}</td>
                <td className="text-right tabular-nums">
                  {row.assignedOpenItems}
                </td>
                <td className="text-right tabular-nums">
                  {formatDuration(row.plannedMinutes)}
                </td>
                <td className="text-right tabular-nums">
                  {formatDuration(row.loggedMinutes)}
                </td>
                <td className="text-right tabular-nums">
                  {row.capacityMinutes === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    formatDuration(row.capacityMinutes)
                  )}
                </td>
                <td className="text-right tabular-nums">
                  {row.utilisationPercent === null ? (
                    <span className="text-fg-muted">No capacity</span>
                  ) : (
                    <span
                      className={
                        overCapacity ? 'text-bad font-medium' : undefined
                      }
                    >
                      {`${Math.round(row.utilisationPercent)}%`}
                    </span>
                  )}
                </td>
              </tr>
            )
          })
        )}
      </ProjectsTable>
    </ProjectsCard>
  )
}
