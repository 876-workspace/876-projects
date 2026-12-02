import type { Metadata } from 'next'
import { goalMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { EditGoalData } from '@/features/projects/components/edit-goal-data'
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
  return goalMetadata(params, 'Edit')
}

export default async function EditGoalPage({ params }: Props) {
  await requireAppAccess({ module: 'goals', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { goalId } = await params

  return (
    <Page>
      <PageBack href={`/goals/${encodeURIComponent(goalId)}`} label="Goal" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Goals
        </p>
        <PageTitle>Edit goal</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <EditGoalData orgId={orgId} goalId={goalId} />
      </Suspense>
    </Page>
  )
}
