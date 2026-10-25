import type { Label } from '@876/projects/contracts'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

/** Projects-owned label list: one quiet responsive table. */
export function ProjectsLabelsTable({ labels }: { labels: readonly Label[] }) {
  return (
    <ProjectsTableCard
      ariaLabel="Labels"
      description="Labels available to organize work."
      footer={`${labels.length} labels`}
    >
      <ProjectsTable
        caption="Labels"
        columns={[
          { key: 'label', header: 'Label' },
          { key: 'color', header: 'Color' },
          { key: 'description', header: 'Description' },
        ]}
      >
        {labels.length === 0 ? (
          <ProjectsTableEmpty colSpan={3} title="No labels yet" />
        ) : (
          labels.map((label) => (
            <tr key={label.id}>
              <td>
                <span className="text-fg text-small inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: label.color }}
                    aria-hidden="true"
                  />
                  {label.name}
                </span>
              </td>
              <td className="text-fg-muted text-caption font-mono">
                {label.color}
              </td>
              <td className="text-fg-muted text-caption">
                {label.description || '—'}
              </td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}
