'use client'

import type { ChangeEvent } from 'react'
import type { Project } from '@876/projects/contracts'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsSegmentedControl } from '@/design-system/primitives/projects-segmented-control'
import {
  MILESTONE_FILTER_OPTIONS,
  type MilestoneFilterStatus,
} from '@/features/projects/milestone-filters'

function submitOnChange(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit()
}

function statusHref(
  project: string | undefined,
  status: MilestoneFilterStatus
): string {
  const params = new URLSearchParams()
  if (project) params.set('project', project)
  if (status !== 'active') params.set('status', status)
  const query = params.toString()
  return query ? `/milestones?${query}` : '/milestones'
}

export function MilestoneFilterBar({
  projects,
  project,
  status,
}: {
  projects: readonly Project[]
  project?: string
  status: MilestoneFilterStatus
}) {
  const filtered = Boolean(
    project || (status && status !== 'all' && status !== 'active')
  )

  return (
    <ProjectsCard>
      <div className="flex flex-wrap items-center gap-3">
        <form action="/milestones" className="flex min-w-0 items-center">
          <label className="sr-only" htmlFor="milestone-project-filter">
            Project
          </label>
          <ProjectsNativeSelect
            id="milestone-project-filter"
            name="project"
            defaultValue={project}
            onChange={submitOnChange}
            className="w-44"
            aria-label="Project"
          >
            <option value="">All projects</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </ProjectsNativeSelect>
          <input type="hidden" name="status" value={status} />
        </form>
        <ProjectsSegmentedControl
          options={MILESTONE_FILTER_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
            href: statusHref(project, option.value),
          }))}
          value={status}
          ariaLabel="Filter by milestone status"
        />
        {filtered ? (
          <ProjectsButton
            href="/milestones"
            variant="ghost"
            size="sm"
            className="ms-auto"
          >
            Reset
          </ProjectsButton>
        ) : null}
      </div>
    </ProjectsCard>
  )
}
