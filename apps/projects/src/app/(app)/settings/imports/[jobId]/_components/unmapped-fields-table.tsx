import type { UnmappedField } from '@876/projects-ui/platform/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'

/** Projects-owned unmapped import fields table. */
export function ProjectsUnmappedFieldsTable({
  fields,
}: {
  fields: readonly UnmappedField[]
}) {
  return (
    <ProjectsTable
      caption="Unmapped fields"
      columns={[
        { key: 'source', header: 'Source' },
        { key: 'field', header: 'Field' },
        { key: 'occurrences', header: 'Occurrences' },
      ]}
    >
      {fields.length === 0 ? (
        <ProjectsTableEmpty colSpan={3} title="No unmapped fields" />
      ) : (
        fields.map((field) => (
          <tr key={`${field.source}:${field.field}`}>
            <td className="text-fg text-[12.5px]">{field.source}</td>
            <td className="text-fg font-mono text-[11.5px]">{field.field}</td>
            <td className="text-fg text-right text-[12.5px] tabular-nums">
              {field.occurrences}
            </td>
          </tr>
        ))
      )}
    </ProjectsTable>
  )
}
