import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { SaveAsTemplateForm } from './save-as-template-form.js'

export async function SaveAsTemplateData({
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
    <SaveAsTemplateForm
      project={{ id: result.data.id, name: result.data.name }}
    />
  )
}
