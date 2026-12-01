import type { Metadata } from 'next'
import { cycleMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditCycleData } from '@/features/projects/components/edit-cycle-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

type Props = { params: Promise<{ cycleId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ cycleId: string }>
}): Promise<Metadata> {
  return cycleMetadata(params, 'Edit')
}

export default async function EditCyclePage({ params }: Props) {
  await requireAppAccess({ module: 'cycles', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { cycleId } = await params

  return (
    <Page>
      <PageBack
        href={`/cycles/${encodeURIComponent(cycleId)}`}
        label="Cycle"
      />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Cycles
        </p>
        <PageTitle>Edit cycle</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <EditCycleData orgId={orgId} cycleId={cycleId} />
      </Suspense>
    </Page>
  )
}
