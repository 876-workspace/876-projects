import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

export const metadata = { title: 'Work item types' }

export default async function WorkItemTypesPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workItemTypes.list(orgId)
  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Work item types</PageTitle>
          <p className="sr-only">The kinds of work this workspace tracks.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <WorkStructureSettings
        kind="work-item-types"
        items={result.data?.data ?? []}
        initialError={result.error}
      />
    </div>
  )
}
