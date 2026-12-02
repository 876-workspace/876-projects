import type { Metadata } from 'next'
import { goalMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { CloneGoalData } from '@/features/projects/components/clone-goal-data'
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

type Props = { params: Promise<{ goalId: string }> }

export async function generateMetadata({
  params,
}: {
  params: Promise<{ goalId: string }>
}): Promise<Metadata> {
  return goalMetadata(params, 'Clone')
}

export default async function CloneGoalPage({ params }: Props) {
  await requireAppAccess({
    module: 'goals',
    permission: 'projects.create',
  })
  const { orgId } = await requireProjectsContext()
  const { goalId } = await params

  return (
    <Page>
      <PageBack href={`/goals/${encodeURIComponent(goalId)}`} label="Goal" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Goals
        </p>
        <PageTitle>Clone goal</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-72 max-w-2xl" />}>
        <CloneGoalData orgId={orgId} goalId={goalId} />
      </Suspense>
    </Page>
  )
}
