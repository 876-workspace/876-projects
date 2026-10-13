import Link from 'next/link'

import { formatDay } from '@876/projects-ui/finance/format-money'

import { formatMinutesAsHours } from '../capacity-input'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

import type { CapacityRow } from '@/types/reporting'

function editHref(capacityId: string): string {
  return `/settings/capacity/${encodeURIComponent(capacityId)}/edit`
}

export function CapacityTable({ rows }: { rows: CapacityRow[] }) {
  return (
    <ProjectsTableCard
      title="Capacity"
      footer={`${rows.length} rows in this view`}
    >
      <ProjectsTable
        caption="Capacity"
        columns={[
          { key: 'member', header: 'Member' },
          { key: 'hours', header: 'Hours per week' },
          { key: 'from', header: 'Effective from' },
          { key: 'to', header: 'Effective to' },
          { key: 'actions', header: '' },
        ]}
      >
        {rows.length === 0 ? (
          <ProjectsTableEmpty colSpan={5} title="No capacity recorded" />
        ) : (
          rows.map((row) => (
            <tr key={row.id}>
              <td className="text-fg text-[12.5px] font-medium">
                {row.member}
              </td>
              <td className="text-fg text-right text-[12.5px] tabular-nums">
                {`${formatMinutesAsHours(row.minutesPerWeek)}h`}
              </td>
              <td className="text-fg text-[12.5px]">
                {formatDay(row.effectiveFrom)}
              </td>
              <td className="text-fg text-[12.5px]">
                {row.effectiveTo === null ? (
                  <span className="text-fg-muted">—</span>
                ) : (
                  formatDay(row.effectiveTo)
                )}
              </td>
              <td className="text-right">
                <Link
                  className="focus-visible:outline-info rounded-sm text-[12px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={editHref(row.id)}
                >
                  Edit
                </Link>
              </td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}
