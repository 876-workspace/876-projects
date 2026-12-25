import type { Metadata } from 'next'
import { cycleMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { CycleDetailData } from './_components/cycle-detail-data.js'
import { Page, PageBack } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

type Props = {
  params: Promise<{ cycleId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ cycleId: string }>
}): Promise<Metadata> {
  return cycleMetadata(params)
}

export default async function CycleDetailPage({ params, searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'cycles',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ cycleId }, search] = await Promise.all([params, searchParams])

  return (
    <Page>
      <PageBack href="/cycles" label="Cycles" />
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <CycleDetailData
          orgId={orgId}
          cycleId={cycleId}
          canEdit={canAccess(access, 'projects.edit')}
          searchParams={search}
        />
      </Suspense>
    </Page>
  )
}
