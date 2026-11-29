import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { CloneProjectForm } from './clone-project-form.js'

export async function CloneProjectData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const result = await projects.projects.retrieve(
    orgId,
    decodeURIComponent(projectId)
  )

  if (result.error?.code === 'projects/project-not-found') notFound()
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The project could not be loaded"
        description={
          result.error?.message ?? 'The project could not be loaded.'
        }
      />
    )

  return (
    <CloneProjectForm
      project={{
        id: result.data.id,
        name: result.data.name,
        key: result.data.key,
      }}
    />
  )
}
