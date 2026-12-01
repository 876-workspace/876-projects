import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'

import { CloneProjectForm } from './clone-project-form.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The project could not be loaded"
      >
        {result.error?.message ?? 'The project could not be loaded.'}
      </Callout>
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
