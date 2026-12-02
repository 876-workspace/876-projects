import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'

import { EditTemplateForm } from './edit-template-form.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The template could not be loaded"
      >
        {result.error?.message ?? 'The template could not be loaded.'}
      </Callout>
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
