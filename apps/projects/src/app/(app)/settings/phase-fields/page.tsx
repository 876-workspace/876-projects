import { PhaseCustomFieldSettings } from '@/features/projects/components/phase-custom-field-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata = { title: 'Phase fields' }

export default async function PhaseFieldsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const fields = await projects.milestones.customFields.list(orgId)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Phase fields"
        description="Custom fields that appear on phases."
      />
      {fields.error ? (
        <ProjectsNotice
          title="Phase fields could not be loaded"
          description={fields.error.message}
        />
      ) : null}
      <PhaseCustomFieldSettings fields={fields.data?.data ?? []} />
    </div>
  )
}
