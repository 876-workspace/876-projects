import type { UnmappedField } from '@/features/platform/types'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

/** Projects-owned unmapped import fields table. */
export function ProjectsUnmappedFieldsTable({
  fields,
}: {
  fields: readonly UnmappedField[]
}) {
  return (
    <Table>
      <TableCaption className="sr-only">Unmapped fields</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Source</TableHead>
          <TableHead>Field</TableHead>
          <TableHead>Occurrences</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {fields.length === 0 ? (
          <TableRow>
            <TableCell colSpan={3} className="text-fg-muted py-12 text-center">
              No unmapped fields
            </TableCell>
          </TableRow>
        ) : (
          fields.map((field) => (
            <TableRow key={`${field.source}:${field.field}`}>
              <TableCell className="text-fg text-small">
                {field.source}
              </TableCell>
              <TableCell className="text-fg text-caption font-mono">
                {field.field}
              </TableCell>
              <TableCell className="text-fg text-small text-right tabular-nums">
                {field.occurrences}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  )
}
