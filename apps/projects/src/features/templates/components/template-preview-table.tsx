import type { TemplatePreview } from '@876/projects-ui/templates/types'
import { formatDay } from '@876/projects-ui/finance/format-money'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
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
    <td className="text-fg text-[12.5px] whitespace-nowrap tabular-nums">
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
          <ul className="text-fg-muted ml-4 flex list-disc flex-col gap-1 text-[12px]">
            {missing.map((group) => (
              <li key={group.label}>
                {`${group.label}: ${group.keys.join(', ')}`}
              </li>
            ))}
          </ul>
        </ProjectsNotice>
      ) : null}

      <p className="text-fg-muted text-[12.5px]">
        {`Starts ${formatDay(preview.startDate)}`}
      </p>

      <section aria-labelledby="template-preview-milestones">
        <h3
          id="template-preview-milestones"
          className="text-fg mb-2 text-[13px] font-medium"
        >
          Milestones
        </h3>
        <ProjectsTable
          caption="Preview milestones"
          columns={[
            { key: 'milestone', header: 'Milestone' },
            { key: 'start', header: 'Start' },
            { key: 'end', header: 'End' },
          ]}
        >
          {preview.milestones.length === 0 ? (
            <ProjectsTableEmpty colSpan={3} title="No milestones" />
          ) : (
            preview.milestones.map((milestone) => (
              <tr key={milestone.ref}>
                <td className="text-fg text-[12.5px] font-medium">
                  {milestone.name}
                </td>
                <DateCell value={milestone.start} />
                <DateCell value={milestone.end} />
              </tr>
            ))
          )}
        </ProjectsTable>
      </section>

      <section aria-labelledby="template-preview-work-items">
        <h3
          id="template-preview-work-items"
          className="text-fg mb-2 text-[13px] font-medium"
        >
          Work items
        </h3>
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
                <td className="text-fg text-[12.5px] font-medium">
                  {item.title}
                </td>
                <DateCell value={item.start} />
                <DateCell value={item.due} />
              </tr>
            ))
          )}
        </ProjectsTable>
      </section>
    </div>
  )
}
