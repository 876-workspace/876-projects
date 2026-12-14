import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

import { ProjectsLabelsTable } from './labels-table.js'
import { Callout } from '@/design-system/data/callout'

export async function LabelsData({
  canEdit = false,
  showArchived = false,
  manageDefinitions = false,
}: { canEdit?: boolean; showArchived?: boolean; manageDefinitions?: boolean }) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.labels.list(orgId, { includeArchived: showArchived })
  const labels = (result.data?.data ?? []).filter((label) => showArchived === (label.archivedAt != null))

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
      <ProjectsLabelsTable labels={labels} canEdit={canEdit} manageDefinitions={manageDefinitions} showArchived={showArchived} />
    </div>
  )
}
