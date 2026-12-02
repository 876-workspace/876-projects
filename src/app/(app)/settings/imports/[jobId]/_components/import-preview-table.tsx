import type { ImportRowPreview } from '@/features/platform/types'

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
    <Table>
      <TableCaption className="sr-only">Import preview</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Row</TableHead>
          <TableHead>Title</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Errors</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {ordered.length === 0 ? (
          <TableRow>
            <TableCell colSpan={4} className="text-fg-muted py-12 text-center">
              No rows to preview
            </TableCell>
          </TableRow>
        ) : (
          ordered.map((row) => (
            <TableRow key={row.rowNumber}>
              <TableCell className="text-fg text-small text-right tabular-nums">
                {row.rowNumber}
              </TableCell>
              <TableCell className="text-fg text-small">
                {row.title === null ? (
                  <span className="text-fg-muted">—</span>
                ) : (
                  row.title
                )}
              </TableCell>
              <TableCell>
                <Badge
                  variant="dot"
                  tone={row.status === 'valid' ? 'positive' : 'negative'}
                >
                  {row.status === 'valid' ? 'Valid' : 'Invalid'}
                </Badge>
              </TableCell>
              <TableCell className="text-fg text-small">
                {row.errors.length === 0 ? (
                  <span className="text-fg-muted">—</span>
                ) : (
                  <ul className="flex list-disc flex-col gap-1 pl-4">
                    {row.errors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                )}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  )
}
