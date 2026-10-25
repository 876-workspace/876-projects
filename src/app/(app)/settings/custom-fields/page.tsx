import { WorkStructureSettings } from '@/features/projects/components/work-structure-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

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
      <ProjectsPageHeader
        title="Custom fields"
        description="Capture the details that matter to your workspace."
      />
      <WorkStructureSettings
        kind="custom-fields"
        items={fields.data?.data ?? []}
        workItemTypes={types.data?.data ?? []}
        initialError={fields.error ?? types.error}
      />
    </div>
  )
}
