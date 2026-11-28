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

import type { UnmappedField } from './types.js'

export type UnmappedFieldsTableProps = {
  fields: readonly UnmappedField[]
}

export function UnmappedFieldsTable({ fields }: UnmappedFieldsTableProps) {
  return (
    <div className="ds-card w-full overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Source</TableHead>
            <TableHead>Field</TableHead>
            <TableHead className="text-right">Occurrences</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fields.length === 0 ? (
            <TableRow>
              <TableCell colSpan={3} className="p-0">
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ClockIcon className="size-6" />
                    </EmptyMedia>
                    <EmptyTitle>No unmapped fields</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            fields.map((field) => (
              <TableRow
                key={`${field.source}:${field.field}`}
                className="transition-colors"
              >
                <TableCell className="text-small">{field.source}</TableCell>
                <TableCell className="font-mono text-xs">
                  {field.field}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {field.occurrences}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
