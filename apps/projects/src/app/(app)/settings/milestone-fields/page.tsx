import { MilestoneCustomFieldSettings } from '@/features/projects/components/milestone-custom-field-settings'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata = { title: 'Goal fields' }

export default async function MilestoneFieldsPage() {
  await requireAppAccess({
    module: 'milestones',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const fields = await projects.milestones.customFields.list(orgId)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Goal fields"
        description="Custom fields that appear on goals."
      />
      {fields.error ? (
        <ProjectsNotice
          title="Goal fields could not be loaded"
          description={fields.error.message}
        />
      ) : null}
      <MilestoneCustomFieldSettings fields={fields.data?.data ?? []} />
    </div>
  )
}
