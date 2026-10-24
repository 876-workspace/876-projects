import type { TemplatePreview } from '@876/projects-ui/templates/types'
import { formatDay } from '@876/projects-ui/finance/format-money'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type MissingGroup = { label: string; keys: string[] }

function missingGroups(missing: TemplatePreview['missing']): MissingGroup[] {
  return [
    { label: 'Work item types', keys: missing.workItemTypes },
    { label: 'Workflow states', keys: missing.workflowStates },
    { label: 'Labels', keys: missing.labels },
  ].filter((group) => group.keys.length > 0)
}

function DateCell({ value }: { value: number | null }) {
  return (
    <td className="text-fg text-small whitespace-nowrap tabular-nums">
      {value === null ? (
        <span className="text-fg-muted">—</span>
      ) : (
        formatDay(value)
      )}
    </td>
  )
}

/** Projects-owned rendering of the template preview. */
export function ProjectsTemplatePreviewTable({
  preview,
}: {
  preview: TemplatePreview
}) {
  const missing = missingGroups(preview.missing)

  return (
    <div className="flex flex-col gap-5">
      {missing.length > 0 ? (
        <ProjectsNotice title="Some references are missing here">
          <ul className="text-fg-muted text-caption ml-4 flex list-disc flex-col gap-1">
            {missing.map((group) => (
              <li key={group.label}>
                {`${group.label}: ${group.keys.join(', ')}`}
              </li>
            ))}
          </ul>
        </ProjectsNotice>
      ) : null}

      <p className="text-fg-muted text-small">
        {`Starts ${formatDay(preview.startDate)}`}
      </p>

      <ProjectsTableCard
        title="Goals"
        footer={`${preview.goals.length} goals in this view`}
      >
        <ProjectsTable
          caption="Preview goals"
          columns={[
            { key: 'goal', header: 'Goal' },
            { key: 'start', header: 'Start' },
            { key: 'end', header: 'End' },
          ]}
        >
          {preview.goals.length === 0 ? (
            <ProjectsTableEmpty colSpan={3} title="No goals" />
          ) : (
            preview.goals.map((goal) => (
              <tr key={goal.ref}>
                <td className="text-fg text-small font-medium">
                  {goal.name}
                </td>
                <DateCell value={goal.start} />
                <DateCell value={goal.end} />
              </tr>
            ))
          )}
        </ProjectsTable>
      </ProjectsTableCard>

      <ProjectsTableCard
        title="Work items"
        footer={`${preview.workItems.length} work items in this view`}
      >
        <ProjectsTable
          caption="Preview work items"
          columns={[
            { key: 'item', header: 'Work item' },
            { key: 'start', header: 'Start' },
            { key: 'due', header: 'Due' },
          ]}
        >
          {preview.workItems.length === 0 ? (
            <ProjectsTableEmpty colSpan={3} title="No work items" />
          ) : (
            preview.workItems.map((item) => (
              <tr key={item.ref}>
                <td className="text-fg text-small font-medium">{item.title}</td>
                <DateCell value={item.start} />
                <DateCell value={item.due} />
              </tr>
            ))
          )}
        </ProjectsTable>
      </ProjectsTableCard>
    </div>
  )
}
