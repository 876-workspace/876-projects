import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsLabelsTable } from './labels-table.js'

export async function LabelsData({ canEdit = false }: { canEdit?: boolean }) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.labels.list(orgId)

  return (
    <div className="flex flex-col gap-3">
      {result.error ? (
        <ProjectsNotice
          title="Some label data could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsLabelsTable labels={result.data?.data ?? []} canEdit={canEdit} />
    </div>
  )
}
