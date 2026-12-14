import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'

import { SaveAsTemplateForm } from './save-as-template-form.js'
import { Callout } from '@/design-system/data/callout'

export async function SaveAsTemplateData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const [result, availableTeams] = await Promise.all([
    projects.projects.retrieve(orgId, decodeURIComponent(projectId)),
    projects.teams.manageable(orgId),
  ])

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
    <SaveAsTemplateForm
      project={{ id: result.data.id, name: result.data.name }}
      teams={availableTeams.data?.data ?? []}
    />
  )
}
