'use client'

import { useSearchParams } from 'next/navigation'
import type { Project } from '@876/projects/contracts'
import {
  GOAL_FILTER_OPTIONS,
  type GoalFilterStatus,
} from '@/features/projects/goal-filters'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import type { ViewPreference } from '@/lib/personalization/views'

export function GoalFilterBar({
  projects,
  project,
  status,
  preference,
  teamId,
  ownerUserId,
  teams = [],
  owners = {},
}: {
  projects: readonly Project[]
  project?: string
  status: GoalFilterStatus
  preference?: ViewPreference
  teamId?: string
  ownerUserId?: string
  teams?: readonly { id: string; name: string }[]
  owners?: Readonly<Record<string, string>>
}) {
  const searchParams = useSearchParams()
  const fields: UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'project',
      label: 'Project',
      defaultValue: '',
      options: [
        { value: '', label: 'All projects' },
        ...projects.map((item) => ({ value: item.id, label: item.name })),
      ],
    },
    {
      kind: 'select',
      paramKey: 'teamId',
      label: 'Team',
      defaultValue: '',
      options: [
        { value: '', label: 'Any team' },
        ...teams.map((team) => ({ value: team.id, label: team.name })),
      ],
    },
    {
      kind: 'select',
      paramKey: 'ownerUserId',
      label: 'Owner',
      defaultValue: '',
      options: [
        { value: '', label: 'Any owner' },
        ...Object.entries(owners).map(([id, name]) => ({
          value: id,
          label: name,
        })),
      ],
    },
  ]
  const { chips, clearHref } = buildActiveFilterChips(
    '/goals',
    searchParams,
    fields,
    { project, teamId, ownerUserId }
  )
  return (
    <PageHeader.Root>
      <PageHeader.Title>
        <ViewHeading
          titleDropdown
          label="Goals"
          basePath="/goals"
          resource="goals.status"
          enablePins
          initialPreference={preference}
          value={status}
          views={GOAL_FILTER_OPTIONS}
        />
      </PageHeader.Title>
      <PageHeader.Actions
        actions={[newAction('goals', '/goals/new', 'New goal')]}
      />
      <PageHeader.Controls>
        {
          <UrlFilterMenu
            basePath="/goals"
            values={{ project, teamId, ownerUserId }}
            fields={fields}
          />
        }
        {chips.length ? (
          <ActiveFilterChips chips={chips} clearHref={clearHref} />
        ) : undefined}
      </PageHeader.Controls>
    </PageHeader.Root>
  )
}
