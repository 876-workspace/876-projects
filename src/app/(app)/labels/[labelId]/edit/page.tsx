import { Suspense } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { LabelRecordData } from '@/features/projects/components/label-record-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Edit label' }

export default async function EditLabelPage({
  params,
}: {
  params: Promise<{ labelId: string }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'labels.create' })
  const { orgId } = await requireProjectsContext()
  const { labelId } = await params

  return (
    <Page>
      <PageBack href={`/labels/${encodeURIComponent(labelId)}`} label="Label" />
      <PageTitle>Edit label</PageTitle>
      <Suspense fallback={<Skeleton className="h-48" />}>
        <LabelRecordData
          orgId={orgId}
          labelId={labelId}
          mode={{ kind: 'edit' }}
        />
      </Suspense>
    </Page>
  )
}
