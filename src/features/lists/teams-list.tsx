'use client'

import type { ReactNode } from 'react'
import type { TeamListRow } from '@876/projects/contracts'

import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import { TeamMark } from '@/features/records/team-mark'

import { DateCell, RecordName, StatusCell, TeamCell } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const teamHref = ({ id }: TeamListRow) =>
  `/settings/teams/${encodeURIComponent(id)}`

const STATUS: Record<
  TeamListRow['status'],
  { label: string; tone: StatusTone }
> = {
  active: { label: 'Active', tone: 'positive' },
  retired: { label: 'Retired', tone: 'neutral' },
}

const ACCESS: Record<TeamListRow['accessMode'], string> = {
  open: 'Open',
  closed: 'Closed',
  private: 'Private',
}

const definition: ListDefinition<TeamListRow> = {
  copy: {
    section: 'Teams',
    noun: 'teams',
    empty: {
      title: 'No teams yet',
      description: 'Teams own projects, issues and cycles.',
    },
    noResults: { title: 'No teams match' },
    error: { title: 'Teams could not be loaded' },
  },
  searchPlaceholder: 'Search teams by name or key…',
  href: teamHref,
  columns: () => ({
    name: {
      cell: (team) => (
        <RecordName
          name={team.name}
          href={teamHref(team)}
          mark={<TeamMark name={team.name} />}
        />
      ),
    },
    key: { cell: ({ key }) => key, cellClassName: 'text-fg-muted font-mono' },
    status: { cell: ({ status }) => <StatusCell {...STATUS[status]} /> },
    access: { cell: ({ accessMode }) => ACCESS[accessMode] },
    parent: {
      cell: (team) => (
        <TeamCell id={team.parentTeamId} name={team.parentTeamName} />
      ),
    },
    members: {
      cell: ({ memberCount }) => memberCount,
      cellClassName: 'tabular-nums',
    },
    createdAt: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ name }) => `Open ${name}`,
    primary: ({ name }) => name,
    secondary: (team) => [
      team.key,
      team.status === 'active' ? null : STATUS[team.status].label,
      ACCESS[team.accessMode],
      team.parentTeamName,
    ],
    meta: ({ memberCount }) =>
      `${memberCount} ${memberCount === 1 ? 'member' : 'members'}`,
  }),
  groupValue: (team, field) =>
    field === 'status'
      ? team.status
      : field === 'access'
        ? team.accessMode
        : null,
}

export function TeamsList({
  served,
  children,
}: {
  served: ServedRows<ListPage<TeamListRow>>
  children?: ReactNode
}) {
  return (
    <ListSection definition={definition} served={served}>
      {children}
    </ListSection>
  )
}
