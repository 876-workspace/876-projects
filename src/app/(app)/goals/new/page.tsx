import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewGoalData } from '@/features/projects/components/new-goal-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New goal' }

export default async function NewGoalPage() {
  await requireAppAccess({ module: 'goals', permission: 'projects.create' })

  return (
    <Page>
      <PageBack href="/goals" label="Goals" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Goals
        </p>
        <PageTitle>New goal</PageTitle>
        <PageDescription>Define a new goal.</PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <NewGoalData />
      </Suspense>
    </Page>
  )
}
