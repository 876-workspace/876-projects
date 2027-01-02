'use client'

import type { ReactNode } from 'react'

import type { ProjectTemplate } from '@/features/templates/types'
import { formatDay } from '@/features/finance/format-money'
import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { completeColumns } from '@/design-system/data/complete-table'

const BASE_PATH = '/settings/templates'

const templateHref = ({ id }: ProjectTemplate) =>
  `${BASE_PATH}/${encodeURIComponent(id)}`

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

/** The four definition counts as one comparable line, e.g. "4 goals · 2 task lists". */
function formatTemplateCounts(counts: ProjectTemplate['counts']): string {
  return [
    countLabel(counts.goals, 'goal', 'goals'),
    countLabel(counts.taskLists, 'task list', 'task lists'),
    countLabel(counts.workItems, 'work item', 'work items'),
    countLabel(counts.dependencies, 'dependency', 'dependencies'),
  ].join(' · ')
}

const scopeOf = ({ teamId }: ProjectTemplate) => (teamId ? 'Team' : 'Workspace')

const COLUMNS = completeColumns<ProjectTemplate>([
  {
    id: 'name',
    label: 'Template',
    value: (row) => row.name,
    cell: (row) => (
      <RecordName
        name={row.name}
        href={templateHref(row)}
        detail={row.description}
      />
    ),
  },
  { id: 'scope', label: 'Scope', value: scopeOf, cell: scopeOf },
  {
    id: 'key',
    label: 'Key',
    value: (row) => row.key,
    cellClassName: 'font-mono',
    cell: (row) => row.key,
  },
  {
    id: 'version',
    label: 'Version',
    value: (row) => row.currentVersion,
    cell: (row) => `v${row.currentVersion}`,
  },
  {
    id: 'counts',
    label: 'Counts',
    cell: (row) => formatTemplateCounts(row.counts),
  },
  {
    id: 'updated',
    label: 'Updated',
    value: (row) => row.updatedAt,
    cell: (row) => formatDay(row.updatedAt),
  },
])

const PHONE_ROW = {
  label: (row: ProjectTemplate) => `Open ${row.name}`,
  primary: (row: ProjectTemplate) => row.name,
  secondary: (row: ProjectTemplate) => [
    scopeOf(row),
    `v${row.currentVersion}`,
    formatTemplateCounts(row.counts),
  ],
}

const COPY = {
  section: 'Project templates',
  noun: 'templates',
  empty: { title: 'No templates yet' },
  noResults: { title: 'No templates match' },
  error: { title: 'Templates could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search templates…',
  text: (row: ProjectTemplate) =>
    `${row.name} ${row.key} ${row.description ?? ''}`,
}

/** The project templates, on their settings page or inside a team. */
export function ProjectsTemplateList({
  templates,
  error,
  header,
}: {
  templates: readonly ProjectTemplate[]
  error?: ListLoadError | null
  header?: { title: ReactNode; actions?: readonly PageAction[] }
}) {
  return (
    <CompleteList
      resource="projects.templates"
      copy={COPY}
      rows={templates}
      columns={COLUMNS}
      phoneRow={PHONE_ROW}
      href={templateHref}
      // A team shows its templates as one part of its page.
      search={header ? SEARCH : undefined}
      header={header}
      surface={header ? 'page' : undefined}
      error={error}
    />
  )
}
