import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'

export const metadata = { title: 'Work item types' }

export default async function WorkItemTypesPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workItemTypes.list(orgId)
  return (
    <div className="flex min-w-0 flex-col">
      <ResourceToolbar
        title="Work item types"
        description="The kinds of work this workspace tracks."
      />
      <WorkStructureSettings
        kind="work-item-types"
        items={result.data?.data ?? []}
        initialError={result.error}
      />
    </div>
  )
}
