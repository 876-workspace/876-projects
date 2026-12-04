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
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import type { ViewPreference } from '@/lib/personalization/views'

export function GoalFilterBar({
  projects,
  project,
  status,
  preference,
}: {
  projects: readonly Project[]
  project?: string
  status: GoalFilterStatus
  preference?: ViewPreference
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
  ]
  const { chips, clearHref } = buildActiveFilterChips(
    '/goals',
    searchParams,
    fields,
    { project }
  )
  return (
    <ResourceToolbar
      titleView={
        <ViewHeading
          titleDropdown
          label="Goals"
          basePath="/goals"
          resource="goals.status"
          initialPreference={preference}
          value={status}
          views={GOAL_FILTER_OPTIONS}
        />
      }
      controls={
        <UrlFilterMenu basePath="/goals" values={{ project }} fields={fields} />
      }
      filters={
        chips.length ? (
          <ActiveFilterChips chips={chips} clearHref={clearHref} />
        ) : undefined
      }
      primaryLabel="New goal"
      primaryHref="/goals/new"
    />
  )
}
