import type { TimeReport, TimeReportRow } from '@876/projects-ui/reports/types'

import { formatDuration } from '@/features/reports/format-duration'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

export type TimeReportTableProps = {
  report: TimeReport
}

const GROUP_LABEL: Record<TimeReport['groupBy'], string> = {
  project: 'Project',
  user: 'Member',
  issue: 'Issue',
}

function totals(rows: readonly TimeReportRow[]) {
  return rows.reduce(
    (sum, row) => ({
      billableMinutes: sum.billableMinutes + row.billableMinutes,
      nonBillableMinutes: sum.nonBillableMinutes + row.nonBillableMinutes,
    }),
    { billableMinutes: 0, nonBillableMinutes: 0 }
  )
}

export function TimeReportTable({ report }: TimeReportTableProps) {
  const sum = totals(report.data)

  return (
    <ProjectsCard padding={false}>
      <ProjectsTable
        caption="Time by group"
        columns={[
          { key: 'group', header: GROUP_LABEL[report.groupBy] },
          { key: 'billable', header: 'Billable', className: 'text-right' },
          {
            key: 'non-billable',
            header: 'Non-billable',
            className: 'text-right',
          },
          { key: 'total', header: 'Total', className: 'text-right' },
        ]}
        footer={
          report.data.length === 0 ? undefined : (
            <tr>
              <td className="text-fg font-medium">Total</td>
              <td className="text-right font-medium tabular-nums">
                {formatDuration(sum.billableMinutes)}
              </td>
              <td className="text-right font-medium tabular-nums">
                {formatDuration(sum.nonBillableMinutes)}
              </td>
              <td className="text-right font-medium tabular-nums">
                {formatDuration(sum.billableMinutes + sum.nonBillableMinutes)}
              </td>
            </tr>
          )
        }
      >
        {report.data.length === 0 ? (
          <ProjectsTableEmpty colSpan={4} title="No time logged" />
        ) : (
          report.data.map((row) => (
            <tr key={row.key}>
              <td className="text-fg font-medium">{row.label}</td>
              <td className="text-right tabular-nums">
                {formatDuration(row.billableMinutes)}
              </td>
              <td className="text-right tabular-nums">
                {formatDuration(row.nonBillableMinutes)}
              </td>
              <td className="text-right tabular-nums">
                {formatDuration(row.billableMinutes + row.nonBillableMinutes)}
              </td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsCard>
  )
}
