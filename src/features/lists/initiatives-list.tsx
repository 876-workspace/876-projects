'use client'

import type { InitiativeListRow } from '@876/projects/contracts'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  formatPrecisionDate,
  HEALTH_LABEL,
  initiativeHealthTone,
  initiativeStatusTone,
  PRIORITY_LABEL,
  progressText,
  STATUS_LABEL,
} from '@/features/initiatives/initiative-display'
import { personLabel } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  HealthCell,
  NONE,
  PersonCell,
  ProgressCell,
  RecordName,
  StatusCell,
  TeamCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const initiativeHref = ({ id }: InitiativeListRow) =>
  `/initiatives/${encodeURIComponent(id)}`

/** At the precision it was entered: "Q2 2026", never a false day. */
const targetOf = (initiative: InitiativeListRow) =>
  initiative.targetDate === null
    ? null
    : formatPrecisionDate(initiative.targetDate, initiative.targetDatePrecision)

const definition: ListDefinition<InitiativeListRow> = {
  copy: {
    section: 'Initiatives',
    noun: 'initiatives',
    empty: {
      title: 'No initiatives yet',
      description:
        'An initiative groups projects that work towards one outcome.',
    },
    noResults: { title: 'No initiatives match' },
    error: { title: 'Initiatives could not be loaded' },
  },
  searchPlaceholder: 'Search initiatives by name…',
  href: initiativeHref,
  columns: (context) => ({
    name: {
      cell: (initiative) => (
        <RecordName
          name={initiative.name}
          href={initiativeHref(initiative)}
          detail={initiative.summary}
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell
          label={STATUS_LABEL[status]}
          tone={initiativeStatusTone(status)}
        />
      ),
    },
    health: {
      cell: ({ health }) => (
        <HealthCell
          health={health}
          label={HEALTH_LABEL[health]}
          tone={initiativeHealthTone(health)}
        />
      ),
    },
    priority: {
      cell: ({ priority }) =>
        priority === 'none' ? NONE : PRIORITY_LABEL[priority],
    },
    owner: {
      cell: ({ ownerUserId }) => <PersonCell id={ownerUserId} {...context} />,
    },
    leadTeam: {
      cell: ({ leadTeamId, leadTeamName }) => (
        <TeamCell id={leadTeamId} name={leadTeamName} />
      ),
    },
    targetDate: {
      cell: (initiative) => targetOf(initiative) ?? NONE,
      cellClassName: 'tabular-nums',
    },
    progress: {
      cell: ({ rollup }) => (
        <ProgressCell
          percentage={rollup?.percentage ?? null}
          label={progressText(rollup)}
        />
      ),
    },
  }),
  phoneRow: ({ people }) => ({
    label: ({ name }) => `Open ${name}`,
    primary: ({ name }) => name,
    secondary: (initiative) => [
      initiative.status === 'active' ? null : STATUS_LABEL[initiative.status],
      initiative.health === 'at-risk' || initiative.health === 'off-track'
        ? HEALTH_LABEL[initiative.health]
        : null,
      initiative.ownerUserId
        ? personLabel(people, initiative.ownerUserId, '')
        : initiative.leadTeamName,
      progressText(initiative.rollup),
    ],
    meta: targetOf,
  }),
  groupValue: (initiative, field) => {
    switch (field) {
      case 'status':
        return initiative.status
      case 'health':
        return initiative.health
      case 'priority':
        return initiative.priority
      case 'owner':
        return initiative.ownerUserId
      case 'leadTeam':
        return initiative.leadTeamId
      default:
        return null
    }
  },
  groupLabel: (initiative, field, { people }) => {
    if (field === 'owner')
      return personLabel(people, initiative.ownerUserId, 'No owner')
    if (field !== 'leadTeam') return undefined
    return initiative.leadTeamId
      ? (initiative.leadTeamName ?? 'Private team')
      : 'No lead team'
  },
}

export function InitiativesList({
  served,
  actions,
  newHref,
}: {
  served: ServedRows<ListPage<InitiativeListRow>>
  actions: PageAction[]
  newHref?: string
}) {
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={
        newHref ? { label: 'New initiative', href: newHref } : undefined
      }
    />
  )
}
