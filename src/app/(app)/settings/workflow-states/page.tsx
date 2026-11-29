import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

export const metadata = { title: 'Workflow states' }

export default async function WorkflowStatesPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workflowStates.list(orgId)
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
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
