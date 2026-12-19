import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LabelsData } from '@/features/projects/components/labels-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Labels' }

export default async function LabelsPage() {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const canEdit = canAccess(access, 'labels.create')

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Labels</PageTitle>
        </PageHeader.Title>
        <PageHeader.Actions
          actions={
            canEdit
              ? [
                  newAction('labels', '/labels/new', 'Add'),
                  {
                    id: 'labels.add-group',
                    kind: 'link',
                    href: '/labels/new?group=1',
                    label: 'Add group',
                    placement: 'secondary',
                  },
                ]
              : []
          }
        />
      </PageHeader.Root>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <LabelsData canEdit={canEdit} />
      </Suspense>
    </Page>
  )
}
