import type { TemplateIncludeFlags } from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'

import { ProjectsTemplatePreviewTable } from './template-preview-table.js'
import { Callout } from '@/design-system/data/callout'

export async function TemplatePreviewData({
  orgId,
  templateId,
  startDate,
  include,
}: {
  orgId: string
  templateId: string
  startDate: number
  include: Required<TemplateIncludeFlags>
}) {
  const result = await projects.projectTemplates.preview(orgId, templateId, {
    startDate,
    ...include,
  })

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The preview could not be built"
      >
        {result.error?.message ?? 'The preview could not be built.'}
      </Callout>
    )

  return <ProjectsTemplatePreviewTable preview={result.data} />
}
