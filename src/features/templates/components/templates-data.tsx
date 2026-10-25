import { projects } from '@/lib/clients/projects'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsTemplateList } from './template-list.js'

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
      <ProjectsTableCard
        ariaLabel="Templates"
        footer={`${(result.data?.data ?? []).length} templates in this view`}
      >
        <ProjectsTemplateList
          templates={result.data?.data ?? []}
          hrefBase="/settings/templates"
        />
      </ProjectsTableCard>
    </div>
  )
}
