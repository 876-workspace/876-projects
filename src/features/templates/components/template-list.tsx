import Link from 'next/link'

import type { ProjectTemplate } from '@/features/templates/types'
import { formatDay } from '@/features/finance/format-money'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'

const EMPTY_TITLE = 'No templates yet'

function templateHref(hrefBase: string, templateId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(templateId)}`
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** The four definition counts as one comparable line, e.g. "4 goals · 2 task lists". */
export function formatTemplateCounts(
  counts: ProjectTemplate['counts']
): string {
  return [
    countLabel(counts.goals, 'goal', 'goals'),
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
    <Table>
      <TableCaption className="sr-only">Project templates</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Template</TableHead>
          <TableHead>Scope</TableHead>
          <TableHead>Key</TableHead>
          <TableHead>Version</TableHead>
          <TableHead>Counts</TableHead>
          <TableHead>Updated</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {templates.length === 0 ? (
          <TableRow>
            <TableCell colSpan={6} className="py-8">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>{EMPTY_TITLE}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            </TableCell>
          </TableRow>
        ) : (
          templates.map((template) => (
            <TableRow key={template.id}>
              <TableCell className="whitespace-normal">
                <div className="min-w-0">
                  <Link
                    className="text-fg focus-visible:outline-info text-small rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={templateHref(hrefBase, template.id)}
                  >
                    {template.name}
                  </Link>
                  {template.description ? (
                    <p className="text-fg-muted text-caption max-w-md truncate">
                      {template.description}
                    </p>
                  ) : null}
                </div>
              </TableCell>
              <TableCell className="text-fg-muted text-caption">
                {template.teamId ? 'Team' : 'Workspace'}
              </TableCell>
              <TableCell className="text-fg-muted text-caption font-mono">
                {template.key}
              </TableCell>
              <TableCell className="text-fg text-small tabular-nums">
                {`v${template.currentVersion}`}
              </TableCell>
              <TableCell className="text-fg text-small tabular-nums">
                {formatTemplateCounts(template.counts)}
              </TableCell>
              <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                {formatDay(template.updatedAt)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  )
}
