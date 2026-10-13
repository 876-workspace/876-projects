import Link from 'next/link'

import type { ProjectTemplate } from '@876/projects-ui/templates/types'
import { formatDay } from '@876/projects-ui/finance/format-money'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'

const EMPTY_TITLE = 'No templates yet'

function templateHref(hrefBase: string, templateId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(templateId)}`
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** The four definition counts as one comparable line, e.g. "4 milestones · 2 task lists". */
export function formatTemplateCounts(
  counts: ProjectTemplate['counts']
): string {
  return [
    countLabel(counts.milestones, 'milestone', 'milestones'),
    countLabel(counts.taskLists, 'task list', 'task lists'),
    countLabel(counts.workItems, 'work item', 'work items'),
    countLabel(counts.dependencies, 'dependency', 'dependencies'),
  ].join(' · ')
}

/** Projects-owned template list: one quiet responsive table. */
export function ProjectsTemplateList({
  templates,
  hrefBase,
}: {
  templates: readonly ProjectTemplate[]
  hrefBase: string
}) {
  return (
    <ProjectsTable
      caption="Project templates"
      columns={[
        { key: 'template', header: 'Template' },
        { key: 'key', header: 'Key' },
        { key: 'version', header: 'Version' },
        { key: 'counts', header: 'Counts' },
        { key: 'updated', header: 'Updated' },
      ]}
    >
      {templates.length === 0 ? (
        <ProjectsTableEmpty colSpan={5} title={EMPTY_TITLE} />
      ) : (
        templates.map((template) => (
          <tr key={template.id}>
            <td>
              <div className="min-w-0">
                <Link
                  className="text-fg focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={templateHref(hrefBase, template.id)}
                >
                  {template.name}
                </Link>
                {template.description ? (
                  <p className="text-fg-muted max-w-md truncate text-[11.5px]">
                    {template.description}
                  </p>
                ) : null}
              </div>
            </td>
            <td className="text-fg-muted font-mono text-[11.5px]">
              {template.key}
            </td>
            <td className="text-fg text-[12.5px] tabular-nums">
              {`v${template.currentVersion}`}
            </td>
            <td className="text-fg text-[12.5px] tabular-nums">
              {formatTemplateCounts(template.counts)}
            </td>
            <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
              {formatDay(template.updatedAt)}
            </td>
          </tr>
        ))
      )}
    </ProjectsTable>
  )
}
