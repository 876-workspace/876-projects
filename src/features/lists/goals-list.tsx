'use client'

import type { GoalListRow } from '@876/projects/contracts'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  DateCell,
  PersonCell,
  ProjectCell,
  RecordName,
  StatusCell,
  TeamCell,
  workLabel,
  WorkProgressCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const goalHref = ({ id }: GoalListRow) => `/goals/${encodeURIComponent(id)}`

const STATUS: Record<
  GoalListRow['status'],
  { label: string; tone: StatusTone }
> = {
  open: { label: 'Open', tone: 'info' },
  completed: { label: 'Completed', tone: 'positive' },
  canceled: { label: 'Canceled', tone: 'neutral' },
}

const definition: ListDefinition<GoalListRow> = {
  copy: {
    section: 'Goals',
    noun: 'goals',
    empty: {
      title: 'No goals yet',
      description:
        'Goals group issues into a shippable scope with a target date.',
    },
    noResults: { title: 'No goals match' },
    error: { title: 'Goals could not be loaded' },
  },
  searchPlaceholder: 'Search goals by name or key…',
  recordPath: '/goals',
  href: goalHref,
  columns: (context) => ({
    goal: {
      cell: (goal) => (
        <RecordName
          name={goal.name}
          href={goalHref(goal)}
          detail={goal.summary ?? goal.key}
        />
      ),
    },
    project: {
      cell: (goal) => (
        <ProjectCell id={goal.projectId} name={goal.projectName} />
      ),
    },
    status: { cell: ({ status }) => <StatusCell {...STATUS[status]} /> },
    owner: {
      cell: (goal) => <PersonCell id={goal.ownerUserId} {...context} />,
    },
    team: {
      cell: (goal) => <TeamCell id={goal.teamId} name={goal.teamName} />,
    },
    targetDate: {
      cell: ({ targetDate }) => <DateCell value={targetDate} />,
      cellClassName: 'tabular-nums',
    },
    progress: {
      cell: ({ progress }) => <WorkProgressCell progress={progress} />,
    },
  }),
  phoneRow: ({ people }) => ({
    label: ({ name }) => `Open ${name}`,
    primary: ({ name }) => name,
    secondary: (goal) => [
      goal.status === 'open' ? null : STATUS[goal.status].label,
      goal.projectName,
      goal.ownerUserId
        ? personLabel(people, goal.ownerUserId, '')
        : goal.teamName,
      workLabel(goal.progress),
    ],
    meta: ({ targetDate }) =>
      targetDate === null ? null : formatDate(targetDate),
  }),
  groupValue: (goal, field) => {
    if (field === 'status') return goal.status
    if (field === 'project') return goal.projectId
    if (field === 'team') return goal.teamId ?? null
    return field === 'owner' ? (goal.ownerUserId ?? null) : null
  },
  groupLabel: (goal, field, { people }) => {
    if (field === 'project') return goal.projectName ?? 'Private project'
    if (field === 'team')
      return goal.teamId ? (goal.teamName ?? 'Private team') : 'No team'
    return field === 'owner'
      ? personLabel(people, goal.ownerUserId, 'No owner')
      : undefined
  },
}

export function GoalsList({
  served,
  actions,
  newHref,
}: {
  served: ServedRows<ListPage<GoalListRow>>
  actions: PageAction[]
  newHref?: string
}) {
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={newHref ? { label: 'New goal', href: newHref } : undefined}
    />
  )
}
