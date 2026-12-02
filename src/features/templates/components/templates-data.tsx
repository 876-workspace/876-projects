import { projects } from '@/lib/clients/projects'
import { Card, CardContent, CardFooter } from '@/design-system/data/card'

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
      <Card aria-label="Templates" className="py-2">
        <CardContent className="px-0">
          <ProjectsTemplateList
            templates={result.data?.data ?? []}
            hrefBase="/settings/templates"
          />
        </CardContent>
        <CardFooter className="text-fg-muted text-caption pb-2">
          {`${(result.data?.data ?? []).length} templates in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
