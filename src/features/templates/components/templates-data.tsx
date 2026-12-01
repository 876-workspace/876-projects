import { projects } from '@/lib/clients/projects'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

import { ProjectsTemplateList } from './template-list.js'
import { Callout } from '@/design-system/data/callout'

export async function TemplatesData({ orgId }: { orgId: string }) {
  const result = await projects.projectTemplates.list(orgId)

  return (
    <div className="flex flex-col gap-4">
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Templates could not be loaded"
        >
          {result.error.message}
        </Callout>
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
