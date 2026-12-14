import { NewLabelForm } from '@/features/projects/components/new-label-form'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { PageBack, PageHeader, PageTitle } from '@/design-system/layout/page'

export const metadata = { title: 'New organization label' }

export default async function NewOrganizationLabelPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'labels.create' })
  const isGroup = (await searchParams).group === '1'
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/labels" label="Organization labels" />
      <PageHeader>
        <PageTitle>{isGroup ? 'New label group' : 'New label'}</PageTitle>
      </PageHeader>
      <NewLabelForm isGroup={isGroup} returnTo="/settings/labels" />
    </div>
  )
}
