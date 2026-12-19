import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  canAccess,
  canAccessModule,
  hasAccessFeature,
} from '@/lib/auth/access-context'
import { requireAppPermission } from '@/lib/auth/require-projects-context'
import { AGENTS_FLAG } from '@/lib/features'

import { Page } from '@/design-system/layout/page'
import { InstallHint } from '@/design-system/adaptive/pwa/install-hint'
import { DashboardWidgetsData } from './_components/dashboard-widgets-data.js'
import { HomeData, HomeSkeleton } from './_components/home-data.js'

export const metadata: Metadata = {
  title: 'Home',
  description: 'Projects, issues, and the work this organization is tracking.',
}

export default async function HomePage({ searchParams }: {
  searchParams: Promise<{ completed?: string | string[] }>
}) {
  const access = await requireAppPermission('dashboard.view')
  const canViewDelivery =
    canAccessModule(access, 'delivery') && canAccess(access, 'delivery.view')
  const canViewCompleted =
    canAccessModule(access, 'issues') && canAccess(access, 'issues.view')
  const agentsEnabled = canViewDelivery && hasAccessFeature(access, AGENTS_FLAG)

  return (
    <Page hub>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeData
          canViewDelivery={canViewDelivery}
          agentsEnabled={agentsEnabled}
          canViewCompleted={canViewCompleted}
          searchParams={searchParams}
        />
      </Suspense>
      <Suspense fallback={null}>
        <DashboardWidgetsData />
      </Suspense>
      {/* Phones in a browser tab, from the second visit (Phase 7). */}
      <InstallHint />
    </Page>
  )
}
