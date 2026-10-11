import Link from 'next/link'

import { formatDay } from '@876/projects-ui/finance/format-money'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@876/projects-ui/custom-modules/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusDot } from '@/design-system/data/status-dot'

export type ProjectsRecordListColumn = {
  fieldKey: string
  label: string
}

const EMPTY_TITLE = 'No records yet'
const EMPTY_CELL = '—'

function recordHref(hrefBase: string, recordId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(recordId)}`
}

export function formatRecordValue(
  value: string | string[] | number | boolean | null | undefined
): string {
  if (value === null || value === undefined) return EMPTY_CELL
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) {
    return value.length === 0 ? EMPTY_CELL : value.join(', ')
  }
  return value === '' ? EMPTY_CELL : value
}

function statusTone(category: CustomModuleStatus['category'] | undefined) {
  if (category === 'done') return 'positive' as const
  if (category === 'in-progress') return 'warning' as const
  return 'neutral' as const
}

/** Projects-owned custom-module record list: one quiet responsive table. */
export function ProjectsRecordList({
  records,
  statuses,
  columns = [],
  hrefBase,
}: {
  records: readonly CustomModuleRecord[]
  statuses?: readonly CustomModuleStatus[]
  columns?: readonly ProjectsRecordListColumn[]
  hrefBase: string
}) {
  const visibleColumns = columns.slice(0, 4)

  return (
    <ProjectsTable
      caption="Module records"
      columns={[
        { key: 'title', header: 'Title' },
        { key: 'status', header: 'Status' },
        ...visibleColumns.map((column) => ({
          key: column.fieldKey,
          header: column.label,
        })),
        { key: 'updated', header: 'Updated' },
      ]}
    >
      {records.length === 0 ? (
        <ProjectsTableEmpty
          colSpan={3 + visibleColumns.length}
          title={EMPTY_TITLE}
        />
      ) : (
        records.map((record) => {
          const match = statuses?.find(
            (status) => status.key === record.statusKey
          )
          return (
            <tr key={record.id}>
              <td>
                <Link
                  className="text-fg focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={recordHref(hrefBase, record.id)}
                >
                  {record.title}
                </Link>
              </td>
              <td>
                <StatusDot tone={statusTone(match?.category)}>
                  {match?.label ?? record.statusKey}
                </StatusDot>
              </td>
              {visibleColumns.map((column) => (
                <td key={column.fieldKey} className="text-fg text-[12.5px]">
                  {formatRecordValue(record.values[column.fieldKey])}
                </td>
              ))}
              <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
                {formatDay(record.updatedAt)}
              </td>
            </tr>
          )
        })
      )}
    </ProjectsTable>
  )
}
