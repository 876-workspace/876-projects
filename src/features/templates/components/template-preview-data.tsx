import type { TemplateIncludeFlags } from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsTemplatePreviewTable } from './template-preview-table.js'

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
      <ProjectsNotice
        title="The preview could not be built"
        description={result.error?.message ?? 'The preview could not be built.'}
      />
    )

  return <ProjectsTemplatePreviewTable preview={result.data} />
}
