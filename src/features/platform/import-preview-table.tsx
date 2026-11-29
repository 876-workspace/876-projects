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

import type { ImportRowPreview } from './types.js'

export type ImportPreviewTableProps = {
  rows: readonly ImportRowPreview[]
}

function sortedRows(rows: readonly ImportRowPreview[]): ImportRowPreview[] {
  return [...rows].sort((a, b) => {
    if (a.status === b.status) return a.rowNumber - b.rowNumber
    return a.status === 'invalid' ? -1 : 1
  })
}

export function ImportPreviewTable({ rows }: ImportPreviewTableProps) {
  const ordered = sortedRows(rows)

  return (
    <div className="ds-card w-full overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-right">Row</TableHead>
            <TableHead>Title</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Errors</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordered.length === 0 ? (
            <TableRow>
              <TableCell colSpan={4} className="p-0">
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ClockIcon className="size-6" />
                    </EmptyMedia>
                    <EmptyTitle>No rows to preview</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            ordered.map((row) => (
              <TableRow key={row.rowNumber} className="transition-colors">
                <TableCell className="text-right tabular-nums">
                  {row.rowNumber}
                </TableCell>
                <TableCell className="text-small">
                  {row.title === null ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    row.title
                  )}
                </TableCell>
                <TableCell>
                  {row.status === 'valid' ? (
                    <span className="text-fg-muted text-small">Valid</span>
                  ) : (
                    <Badge variant="destructive">Invalid</Badge>
                  )}
                </TableCell>
                <TableCell className="text-small">
                  {row.errors.length === 0 ? (
                    <span className="text-fg-muted">—</span>
                  ) : (
                    <ul className="list-disc space-y-1 pl-4">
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
    </div>
  )
}
