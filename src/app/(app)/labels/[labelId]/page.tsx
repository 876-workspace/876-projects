import { Suspense } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { LabelRecordData } from '@/features/projects/components/label-record-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Label' }

export default async function LabelDetailPage({
  params,
}: {
  params: Promise<{ labelId: string }>
}) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const { orgId } = await requireProjectsContext()
  const { labelId } = await params

  return (
    <Page>
      <PageBack href="/labels" label="Labels" />
      <PageTitle>Label</PageTitle>
      <Suspense fallback={<Skeleton className="h-48" />}>
        <LabelRecordData
          orgId={orgId}
          labelId={labelId}
          mode={{
            kind: 'detail',
            canEdit: canAccess(access, 'labels.create'),
            canDelete: canAccess(access, 'labels.delete'),
          }}
        />
      </Suspense>
    </Page>
  )
}
