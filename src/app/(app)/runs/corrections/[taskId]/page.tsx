import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { CorrectionPage } from '@/features/reviews/correction-page'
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

export const metadata: Metadata = { title: 'Correction' }

export default async function CorrectionRoutePage({
  params,
}: {
  params: Promise<{ taskId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { taskId } = await params
  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/runs" className="hover:text-fg">
            Runs
          </Link>
        </p>
        <PageTitle>Correction</PageTitle>
      </PageHeader>
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading correction"
            aria-hidden="true"
          >
            <Skeleton className="h-10" />
            <Skeleton className="h-52" />
          </div>
        }
      >
        <CorrectionPage orgId={orgId} taskId={decodeURIComponent(taskId)} />
      </Suspense>
    </Page>
  )
}
