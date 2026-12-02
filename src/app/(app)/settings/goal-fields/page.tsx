import { GoalCustomFieldSettings } from '@/features/projects/components/goal-custom-field-settings'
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

export const metadata = { title: 'Goal fields' }

export default async function GoalFieldsPage() {
  await requireAppAccess({
    module: 'goals',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const fields = await projects.goals.customFields.list(orgId)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Goal fields</PageTitle>
        <PageDescription>Custom fields that appear on goals.</PageDescription>
      </PageHeader>
      {fields.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Goal fields could not be loaded"
        >
          {fields.error.message}
        </Callout>
      ) : null}
      <GoalCustomFieldSettings fields={fields.data?.data ?? []} />
    </div>
  )
}
