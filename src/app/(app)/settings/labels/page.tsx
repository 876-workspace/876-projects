import Link from 'next/link'
import { LabelsData } from '@/features/projects/components/labels-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { buttonVariants } from '@/design-system/primitives/button'

export const metadata = { title: 'Organization labels' }

export default async function OrganizationLabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>
}) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const canEdit = canAccess(access, 'labels.create')
  const showArchived = (await searchParams).view === 'archived'
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Organization labels</PageTitle>
          <p className="sr-only">Shared labels are available to every project in this workspace.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={[...(canEdit ? [newAction('settings.labels', '/settings/labels/new', 'Add label')] : [])]} />
        <PageHeader.Controls>
          {
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <Link
                href="/settings/labels/new?group=1"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Add group
              </Link>
            ) : null}
            <Link
              href={
                showArchived
                  ? '/settings/labels'
                  : '/settings/labels?view=archived'
              }
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {showArchived ? 'Active labels' : 'Archived labels'}
            </Link>
          </div>
        }
        </PageHeader.Controls>
      </PageHeader.Root>
      <LabelsData
        canEdit={canEdit}
        showArchived={showArchived}
        manageDefinitions
      />
    </div>
  )
}
