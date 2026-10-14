'use client'

import type { ChangeEvent } from 'react'
import type { Project } from '@876/projects/contracts'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

function submitOnChange(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit()
}

export function MilestoneFilterBar({
  projects,
  project,
  status,
}: {
  projects: readonly Project[]
  project: string
  status: string
}) {
  const filtered = Boolean(project || (status && status !== 'all'))

  return (
    <form action="/milestones" className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="milestone-project-filter">
        Project
      </label>
      <ProjectsNativeSelect
        id="milestone-project-filter"
        name="project"
        defaultValue={project}
        onChange={submitOnChange}
        className="w-40"
        aria-label="Project"
      >
        <option value="">All projects</option>
        {projects.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </ProjectsNativeSelect>
      <label className="sr-only" htmlFor="milestone-status-filter">
        Status
      </label>
      <ProjectsNativeSelect
        id="milestone-status-filter"
        name="status"
        defaultValue={status}
        onChange={submitOnChange}
        className="w-36"
        aria-label="Status"
      >
        <option value="all">All statuses</option>
        <option value="open">Open</option>
        <option value="completed">Completed</option>
        <option value="canceled">Canceled</option>
      </ProjectsNativeSelect>
      {filtered ? (
        <ProjectsButton variant="ghost" size="sm" href="/milestones">
          Clear
        </ProjectsButton>
      ) : null}
    </form>
  )
}
