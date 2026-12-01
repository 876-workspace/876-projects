import type { Metadata } from 'next'
import { Suspense } from 'react'

import { LabelsData } from '@/features/projects/components/labels-data'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { buttonVariants } from '@/design-system/primitives/button'
import { Skeleton } from '@/design-system/data/skeleton'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Labels' }

export default async function LabelsPage() {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const canEdit = canAccess(access, 'labels.create')

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Labels"
        actions={
          canEdit ? (
            <div className="flex gap-2">
              <Link
                href={'/labels/new?group=1'}
                className={buttonVariants({ variant: 'secondary' })}
              >
                Add group
              </Link>
              <Link href={'/labels/new'} className={buttonVariants()}>
                Add
              </Link>
            </div>
          ) : undefined
        }
      />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <LabelsData canEdit={canEdit} />
      </Suspense>
    </div>
  )
}
