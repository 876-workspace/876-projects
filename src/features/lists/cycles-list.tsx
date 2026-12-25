'use client'

import type { ReactNode } from 'react'
import type { CycleListRow } from '@876/projects/contracts'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import type { StateAction } from '@/design-system/adaptive/states/list-states'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  DateCell,
  NONE,
  ProjectCell,
  RecordName,
  StatusCell,
  TeamCell,
  workLabel,
  WorkProgressCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const cycleHref = ({ id }: CycleListRow) => `/cycles/${encodeURIComponent(id)}`

const STATUS: Record<
  CycleListRow['status'],
  { label: string; tone: StatusTone }
> = {
  active: { label: 'Active', tone: 'info' },
  upcoming: { label: 'Upcoming', tone: 'neutral' },
  completed: { label: 'Completed', tone: 'positive' },
}

const datesOf = ({ startsAt, endsAt }: CycleListRow) =>
  `${formatDate(startsAt)} to ${formatDate(endsAt)}`

const definition: ListDefinition<CycleListRow> = {
  copy: {
    section: 'Cycles',
    noun: 'cycles',
    empty: {
      title: 'No cycles yet',
      description: 'A cycle is a fixed period of work with its own issues.',
    },
    noResults: { title: 'No cycles match' },
    error: { title: 'Cycles could not be loaded' },
  },
  searchPlaceholder: 'Search cycles by name…',
  href: cycleHref,
  columns: () => ({
    name: {
      cell: (cycle) => (
        <RecordName
          name={cycle.name}
          href={cycleHref(cycle)}
          detail={cycle.focus}
        />
      ),
    },
    project: {
      cell: (cycle) => (
        <ProjectCell id={cycle.projectId} name={cycle.projectName} />
      ),
    },
    team: {
      cell: (cycle) => <TeamCell id={cycle.teamId} name={cycle.teamName} />,
    },
    status: { cell: ({ status }) => <StatusCell {...STATUS[status]} /> },
    startsAt: {
      cell: ({ startsAt }) => <DateCell value={startsAt} />,
      cellClassName: 'tabular-nums',
    },
    endsAt: {
      cell: ({ endsAt }) => <DateCell value={endsAt} />,
      cellClassName: 'tabular-nums',
    },
    progress: {
      cell: ({ progress }) => <WorkProgressCell progress={progress} />,
    },
    estimate: {
      cell: ({ progress }) =>
        progress.estimatePoints
          ? `${progress.completedEstimatePoints} of ${progress.estimatePoints}`
          : NONE,
      cellClassName: 'tabular-nums',
    },
    scope: {
      cell: ({ progress: { scopeAdded, scopeRemoved } }) =>
        scopeAdded || scopeRemoved ? `+${scopeAdded} / −${scopeRemoved}` : NONE,
      cellClassName: 'tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ name }) => `Open ${name}`,
    primary: ({ name }) => name,
    secondary: (cycle) => [
      cycle.status === 'active' ? null : STATUS[cycle.status].label,
      cycle.projectName ?? cycle.teamName,
      datesOf(cycle),
    ],
    meta: ({ progress }) => workLabel(progress),
  }),
  groupValue: (cycle, field) => {
    if (field === 'status') return cycle.status
    if (field === 'project') return cycle.projectId
    return field === 'team' ? (cycle.teamId ?? null) : null
  },
  groupLabel: (cycle, field) => {
    if (field === 'project')
      return cycle.projectId
        ? (cycle.projectName ?? 'Private project')
        : 'No project'
    if (field === 'team')
      return cycle.teamId ? (cycle.teamName ?? 'Private team') : 'No team'
    return undefined
  },
}

export function CyclesList({
  served,
  actions,
  emptyAction,
  label,
  children,
}: {
  served: ServedRows<ListPage<CycleListRow>>
  actions?: PageAction[]
  emptyAction?: StateAction
  label?: string
  children?: ReactNode
}) {
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={emptyAction}
      label={label}
    >
      {children}
    </ListSection>
  )
}
