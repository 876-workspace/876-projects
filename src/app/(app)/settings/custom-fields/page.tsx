import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

export const metadata = { title: 'Custom fields' }

export default async function CustomFieldsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const [fields, types] = await Promise.all([
    projects.customFields.list(orgId),
    projects.workItemTypes.list(orgId),
  ])
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Custom fields</PageTitle>
        <PageDescription>
          Capture the details that matter to your workspace.
        </PageDescription>
      </PageHeader>
      <WorkStructureSettings
        kind="custom-fields"
        items={fields.data?.data ?? []}
        workItemTypes={types.data?.data ?? []}
        initialError={fields.error ?? types.error}
      />
    </div>
  )
}
