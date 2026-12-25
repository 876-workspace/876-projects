'use client'

import type { PlanListRow } from '@876/projects/contracts'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  choiceLabel,
  DateCell,
  IssueCell,
  NONE,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const planHref = ({ id, projectId }: PlanListRow) =>
  `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(id)}`

const TONES: Record<PlanListRow['status'], StatusTone> = {
  active: 'info',
  draft: 'neutral',
  completed: 'positive',
  superseded: 'neutral',
}
const label = (field: 'status' | 'kind', value: string) =>
  choiceLabel('projects.plans', field, value)

const goalNames = ({ goals }: PlanListRow) =>
  goals.map(({ name }) => name).join(', ') || null

const definition: ListDefinition<PlanListRow> = {
  copy: {
    section: 'Plans',
    noun: 'plans',
    empty: {
      title: 'No plans yet',
      description: 'A plan says how the work of this project will be done.',
    },
    noResults: { title: 'No plans match' },
    error: { title: 'Plans could not be loaded' },
  },
  searchPlaceholder: 'Search plans by title or summary…',
  href: planHref,
  columns: () => ({
    plan: {
      cell: (plan) => (
        <RecordName
          name={plan.title}
          href={planHref(plan)}
          detail={plan.summary}
          trailing={plan.primary ? <Badge tone="info">Primary</Badge> : null}
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell label={label('status', status)} tone={TONES[status]} />
      ),
    },
    kind: {
      cell: ({ kind }) => label('kind', kind),
      cellClassName: 'text-fg-muted',
    },
    goal: { cell: (plan) => goalNames(plan) ?? NONE },
    issue: { cell: ({ issue }) => <IssueCell issue={issue} /> },
    revision: {
      cell: ({ currentRevision }) => currentRevision,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    updated: {
      cell: ({ updatedAt }) => <DateCell value={updatedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: (plan) => [
      plan.primary ? 'Primary' : null,
      plan.status === 'active' ? null : label('status', plan.status),
      label('kind', plan.kind),
      plan.issue?.identifier,
      goalNames(plan),
    ],
    meta: ({ updatedAt }) => formatDate(updatedAt),
  }),
  groupValue: (plan, field) =>
    field === 'status' ? plan.status : field === 'kind' ? plan.kind : null,
}

export function PlansList({
  served,
  actions,
  newHref,
}: {
  served: ServedRows<ListPage<PlanListRow>>
  actions: PageAction[]
  newHref?: string
}) {
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={newHref ? { label: 'New plan', href: newHref } : undefined}
    />
  )
}
