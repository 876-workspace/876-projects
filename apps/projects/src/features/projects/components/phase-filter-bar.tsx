'use client'

import type { ChangeEvent } from 'react'
import type { Project } from '@876/projects/contracts'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

function submitOnChange(event: ChangeEvent<HTMLSelectElement>) {
  event.currentTarget.form?.requestSubmit()
}

export function PhaseFilterBar({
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
    <form action="/phases" className="flex flex-wrap items-end gap-3">
      <label className="block space-y-1.5">
        <span className="text-fg block text-xs font-medium">Project</span>
        <ProjectsNativeSelect
          name="project"
          defaultValue={project}
          onChange={submitOnChange}
          className="min-w-44"
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </ProjectsNativeSelect>
      </label>
      <label className="block space-y-1.5">
        <span className="text-fg block text-xs font-medium">Status</span>
        <ProjectsNativeSelect
          name="status"
          defaultValue={status}
          onChange={submitOnChange}
          className="min-w-36"
          aria-label="Status"
        >
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="completed">Completed</option>
          <option value="canceled">Canceled</option>
        </ProjectsNativeSelect>
      </label>
      {filtered ? (
        <ProjectsButton variant="ghost" size="sm" href="/phases">
          Clear
        </ProjectsButton>
      ) : null}
    </form>
  )
}
