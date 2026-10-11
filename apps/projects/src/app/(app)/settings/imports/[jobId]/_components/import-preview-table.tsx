import type { ImportRowPreview } from '@876/projects-ui/platform/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { StatusDot } from '@/design-system/data/status-dot'

function sortedRows(rows: readonly ImportRowPreview[]): ImportRowPreview[] {
  return [...rows].sort((a, b) => {
    if (a.status === b.status) return a.rowNumber - b.rowNumber
    return a.status === 'invalid' ? -1 : 1
  })
}

/** Projects-owned import preview table: invalid rows first. */
export function ProjectsImportPreviewTable({
  rows,
}: {
  rows: readonly ImportRowPreview[]
}) {
  const ordered = sortedRows(rows)

  return (
    <ProjectsTable
      caption="Import preview"
      columns={[
        { key: 'row', header: 'Row' },
        { key: 'title', header: 'Title' },
        { key: 'status', header: 'Status' },
        { key: 'errors', header: 'Errors' },
      ]}
    >
      {ordered.length === 0 ? (
        <ProjectsTableEmpty colSpan={4} title="No rows to preview" />
      ) : (
        ordered.map((row) => (
          <tr key={row.rowNumber}>
            <td className="text-fg text-right text-[12.5px] tabular-nums">
              {row.rowNumber}
            </td>
            <td className="text-fg text-[12.5px]">
              {row.title === null ? (
                <span className="text-fg-muted">—</span>
              ) : (
                row.title
              )}
            </td>
            <td>
              <StatusDot
                tone={row.status === 'valid' ? 'positive' : 'negative'}
              >
                {row.status === 'valid' ? 'Valid' : 'Invalid'}
              </StatusDot>
            </td>
            <td className="text-fg text-[12.5px]">
              {row.errors.length === 0 ? (
                <span className="text-fg-muted">—</span>
              ) : (
                <ul className="flex list-disc flex-col gap-1 pl-4">
                  {row.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
            </td>
          </tr>
        ))
      )}
    </ProjectsTable>
  )
}
