import { Suspense } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack } from '@/design-system/layout/page'
import { LabelRecordData } from '@/features/projects/components/label-record-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Label' }

export default async function LabelDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ labelId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ labelId }, search] = await Promise.all([params, searchParams])

  return (
    <Page>
      <PageBack href="/labels" label="Labels" />
      <Suspense fallback={<Skeleton className="h-48" />}>
        <LabelRecordData
          orgId={orgId}
          labelId={labelId}
          mode={{
            kind: 'detail',
            canEdit: canAccess(access, 'labels.create'),
            canDelete: canAccess(access, 'labels.delete'),
            searchParams: search,
          }}
        />
      </Suspense>
    </Page>
  )
}
