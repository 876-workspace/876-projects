import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'

export const metadata = { title: 'Workflow states' }

export default async function WorkflowStatesPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workflowStates.list(orgId)
  return (
    <div className="flex min-w-0 flex-col">
      <ResourceToolbar
        title="Workflow states"
        description="Define the stages work moves through."
      />
      <WorkStructureSettings
        kind="workflow-states"
        items={result.data?.data ?? []}
        initialError={result.error}
      />
    </div>
  )
}
