import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

import { ProjectsLabelsTable } from './labels-table.js'
import { Callout } from '@/design-system/data/callout'

export async function LabelsData({ canEdit = false }: { canEdit?: boolean }) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.labels.list(orgId)

  return (
    <div className="flex flex-col gap-3">
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some label data could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : null}
      <ProjectsLabelsTable labels={result.data?.data ?? []} canEdit={canEdit} />
    </div>
  )
}
