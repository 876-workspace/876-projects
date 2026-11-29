import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/components/empty'
import { DocumentDuplicateIcon } from '@/components/ui/icons'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'
import Link from 'next/link'

import { formatDay } from '../finance/format-money.js'
import {
  avatarTone,
  MobileList,
  MobileListCell,
  MobileListEmpty,
} from '../projects/mobile-list.js'
import type { ProjectTemplate } from './types.js'

export type TemplateListProps = {
  templates: readonly ProjectTemplate[]
  hrefBase: string
}

const LINK_CLASS =
  'text-[0.8125rem] font-medium text-fg hover:underline'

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

export function TemplateList({ templates, hrefBase }: TemplateListProps) {
  return (
    <>
      <MobileList>
        {templates.length === 0 ? (
          <MobileListEmpty>{EMPTY_TITLE}</MobileListEmpty>
        ) : (
          templates.map((template) => (
            <MobileListCell
              key={template.id}
              href={templateHref(hrefBase, template.id)}
              label={`View template ${template.name}`}
              avatar={template.key.slice(0, 2).toUpperCase()}
              avatarClassName={avatarTone(template.key)}
              title={template.name}
              subtitle={`${template.key} · v${template.currentVersion}`}
              meta={formatDay(template.updatedAt)}
            />
          ))
        )}
      </MobileList>
      <div className="ds-card hidden w-full overflow-hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Template</TableHead>
              <TableHead>Key</TableHead>
              <TableHead>Version</TableHead>
              <TableHead>Counts</TableHead>
              <TableHead>Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="p-0">
                  <Empty className="py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <DocumentDuplicateIcon className="size-6" />
                      </EmptyMedia>
                      <EmptyTitle>{EMPTY_TITLE}</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              templates.map((template) => (
                <TableRow key={template.id} className="transition-colors">
                  <TableCell>
                    <div className="min-w-0">
                      <Link
                        className={LINK_CLASS}
                        href={templateHref(hrefBase, template.id)}
                      >
                        {template.name}
                      </Link>
                      {template.description ? (
                        <p className="text-muted-foreground text-caption max-w-md truncate">
                          {template.description}
                        </p>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {template.key}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {`v${template.currentVersion}`}
                  </TableCell>
                  <TableCell className="text-fg-body tabular-nums">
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
      </div>
    </>
  )
}
