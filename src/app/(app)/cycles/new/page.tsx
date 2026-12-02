import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewCycleData } from '@/features/projects/components/new-cycle-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New cycle' }

export default async function NewCyclePage() {
  await requireAppAccess({ module: 'cycles', permission: 'projects.edit' })

  return (
    <Page>
      <PageBack href="/cycles" label="Cycles" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Cycles
        </p>
        <PageTitle>New cycle</PageTitle>
        <PageDescription>Define a new planning cycle.</PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <NewCycleData />
      </Suspense>
    </Page>
  )
}
