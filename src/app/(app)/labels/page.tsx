import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { LabelsData } from '@/features/projects/components/labels-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'

export const metadata: Metadata = { title: 'Labels' }

export default async function LabelsPage() {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const canEdit = canAccess(access, 'labels.create')

  return (
    <Page>
      <ResourceToolbar
        title="Labels"
        controls={
          canEdit ? (
            <Link
              href="/labels/new?group=1"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Add group
            </Link>
          ) : undefined
        }
        primaryLabel={canEdit ? 'Add' : undefined}
        primaryHref={canEdit ? '/labels/new' : undefined}
      />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <LabelsData canEdit={canEdit} />
      </Suspense>
    </Page>
  )
}
