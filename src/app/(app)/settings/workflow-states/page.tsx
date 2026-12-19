import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

export const metadata = { title: 'Workflow states' }

export default async function WorkflowStatesPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workflowStates.list(orgId)
  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Workflow states</PageTitle>
          <p className="sr-only">Define the stages work moves through.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <WorkStructureSettings
        kind="workflow-states"
        items={result.data?.data ?? []}
        initialError={result.error}
      />
    </div>
  )
}
