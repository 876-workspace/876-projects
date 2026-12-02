'use client'

import { useRouter } from 'next/navigation'
import type { Project } from '@876/projects/contracts'
import {
  GOAL_FILTER_OPTIONS,
  type GoalFilterStatus,
} from '@/features/projects/goal-filters'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import { NativeSelect } from '@/design-system/forms/native-select'

function goalsHref(project: string | undefined, status: GoalFilterStatus): string {
  const params = new URLSearchParams()
  if (project) params.set('project', project)
  if (status !== 'active') params.set('status', status)
  const query = params.toString()
  return query ? `/goals?${query}` : '/goals'
}

export function GoalFilterBar({
  projects,
  project,
  status,
}: {
  projects: readonly Project[]
  project?: string
  status: GoalFilterStatus
}) {
  const router = useRouter()

  const statusLabel =
    GOAL_FILTER_OPTIONS.find((option) => option.value === status)?.label ??
    'Active'
  const description =
    status === 'all'
      ? 'Every goal in this organization, whatever its status.'
      : `${statusLabel} goals in this organization.`

  const chips: ActiveFilterChip[] = []
  if (project) {
    const projectName =
      projects.find((item) => item.id === project)?.name ?? project
    chips.push({
      id: 'project',
      field: 'Project',
      value: projectName,
      removeHref: goalsHref(undefined, status),
      removeLabel: 'Remove project filter',
    })
  }
  if (status && status !== 'active' && status !== 'all') {
    chips.push({
      id: 'status',
      field: 'Status',
      value: statusLabel,
      removeHref: goalsHref(project, 'active'),
      removeLabel: 'Remove status filter',
    })
  }

  return (
    <ResourceToolbar
      titleView={
        <ViewHeading
          label="Goals"
          paramKey="status"
          basePath="/goals"
          defaultValue="active"
          value={status}
          views={GOAL_FILTER_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
            href: goalsHref(project, option.value),
          }))}
        />
      }
      description={description}
      controls={
        <ListFilterMenu
          label="Filter"
          activeCount={chips.length}
          clearHref={chips.length > 0 ? '/goals' : undefined}
        >
          <FilterField label="Project" htmlFor="goal-project-filter">
            <NativeSelect
              id="goal-project-filter"
              aria-label="Project"
              value={project ?? ''}
              onChange={(event) =>
                router.push(goalsHref(event.target.value || undefined, status))
              }
              className="w-full"
            >
              <option value="">All projects</option>
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </NativeSelect>
          </FilterField>

          <FilterField label="Status" htmlFor="goal-status-filter">
            <NativeSelect
              id="goal-status-filter"
              aria-label="Status"
              value={status}
              onChange={(event) =>
                router.push(
                  goalsHref(project, event.target.value as GoalFilterStatus)
                )
              }
              className="w-full"
            >
              {GOAL_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </FilterField>
        </ListFilterMenu>
      }
      primaryLabel="New goal"
      primaryHref="/goals/new"
      filters={
        chips.length > 0 ? (
          <ActiveFilterChips chips={chips} clearHref="/goals" />
        ) : undefined
      }
    />
  )
}
