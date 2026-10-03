import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { ResourceToolbar } from '@876/ui/resource-toolbar'

import { ActiveNowData } from '@/features/delivery/components/active-now-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Delivery' }

export default async function DeliveryLandingPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <ResourceToolbar title="Delivery" refresh />

      <div className="space-y-6">
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Active now</h2>
          <Suspense
            fallback={<div className="bg-muted h-24 animate-pulse rounded" />}
          >
            <ActiveNowData orgId={orgId} limit={25} />
          </Suspense>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold">Reports</h2>
          <p className="text-muted-foreground text-sm">
            Execution history and the report library.
          </p>
          <Link
            href="/reports/delivery"
            className="text-sm font-medium underline underline-offset-4"
          >
            Open delivery reports
          </Link>
        </section>
      </div>
    </div>
  )
}
