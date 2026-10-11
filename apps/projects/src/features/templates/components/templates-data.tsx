import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsTemplateList } from './template-list'

export async function TemplatesData({ orgId }: { orgId: string }) {
  const result = await projects.projectTemplates.list(orgId)

  return (
    <div className="flex flex-col gap-4">
      {result.error ? (
        <ProjectsNotice
          title="Templates could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsTemplateList
        templates={result.data?.data ?? []}
        hrefBase="/settings/templates"
      />
    </div>
  )
}
