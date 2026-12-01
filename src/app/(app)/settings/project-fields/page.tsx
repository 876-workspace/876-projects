import { ProjectCustomFieldSettings } from '@/features/projects/components/project-custom-field-settings'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Project fields' }

export default async function ProjectFieldsPage() {
  await requireAppAccess({
    module: 'projects',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const fields = await projects.projectCustomFields.list(orgId)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Project fields</PageTitle>
        <PageDescription>
          Custom fields that appear on projects.
        </PageDescription>
      </PageHeader>
      {fields.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Project fields could not be loaded"
        >
          {fields.error.message}
        </Callout>
      ) : null}
      <ProjectCustomFieldSettings fields={fields.data?.data ?? []} />
    </div>
  )
}
