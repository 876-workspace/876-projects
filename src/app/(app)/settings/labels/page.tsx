import Link from 'next/link'
import { LabelsData } from '@/features/projects/components/labels-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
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
      <ResourceToolbar
        title="Organization labels"
        description="Shared labels are available to every project in this workspace."
        primaryLabel={canEdit ? 'Add label' : undefined}
        primaryHref={canEdit ? '/settings/labels/new' : undefined}
        controls={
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
      />
      <LabelsData
        canEdit={canEdit}
        showArchived={showArchived}
        manageDefinitions
      />
    </div>
  )
}
