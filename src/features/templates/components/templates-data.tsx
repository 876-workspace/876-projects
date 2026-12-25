import { projects } from '@/lib/clients/projects'
import { PageTitle } from '@/design-system/layout/page'

import { ProjectsTemplateList } from './template-list.js'

/** The templates page: its header and every template. */
export async function TemplatesData({ orgId }: { orgId: string }) {
  const result = await projects.projectTemplates.list(orgId)

  return (
    <ProjectsTemplateList
      templates={result.data?.data ?? []}
      error={result.error}
      header={{ title: <PageTitle>Templates</PageTitle> }}
    />
  )
}
