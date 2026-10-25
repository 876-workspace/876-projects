import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { EditTemplateForm } from './edit-template-form.js'

export async function EditTemplateData({
  orgId,
  templateId,
}: {
  orgId: string
  templateId: string
}) {
  const result = await projects.projectTemplates.retrieve(
    orgId,
    decodeURIComponent(templateId)
  )

  if (result.error?.code === 'projects/template-not-found') notFound()
  if (result.error || !result.data)
    return (
      <ProjectsNotice
        title="The template could not be loaded"
        description={
          result.error?.message ?? 'The template could not be loaded.'
        }
      />
    )

  return (
    <EditTemplateForm
      template={{
        id: result.data.id,
        name: result.data.name,
        description: result.data.description,
      }}
    />
  )
}
