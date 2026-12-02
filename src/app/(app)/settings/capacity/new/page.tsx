import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewCapacityData } from '@/features/reports/components/new-capacity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New capacity' }

export default async function NewCapacityPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/capacity" label="Capacity" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/capacity" className="hover:text-fg">
          Capacity
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New capacity</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <NewCapacityData orgId={orgId} />
      </Suspense>
    </div>
  )
}
