import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  canAccess,
  canAccessModule,
  hasAccessFeature,
} from '@/lib/auth/access-context'
import { requireAppPermission } from '@/lib/auth/require-projects-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { AGENTS_FLAG } from '@/lib/features'

import { Page } from '@/design-system/layout/page'
import { DashboardWidgetsData } from './_components/dashboard-widgets-data.js'
import { HomeData, HomeSkeleton } from './_components/home-data.js'
import { HomeHeader } from './_components/home-header.js'

export const metadata: Metadata = {
  title: 'Home',
  description: 'Projects, issues, and the work this organization is tracking.',
}

export default async function HomePage({ searchParams }: {
  searchParams: Promise<{ completed?: string | string[] }>
}) {
  const access = await requireAppPermission('dashboard.view')
  const { orgName } = await requireProjectsContext()

  const session = await getAuthSession()
  const sessionUser = isSignedSession(session) ? session.user : null
  const displayName = sessionUser
    ? [sessionUser.firstName, sessionUser.lastName].filter(Boolean).join(' ') ||
      sessionUser.email
    : 'User'
  const canViewDelivery =
    canAccessModule(access, 'delivery') && canAccess(access, 'delivery.view')
  const canViewCompleted =
    canAccessModule(access, 'issues') && canAccess(access, 'issues.view')
  const agentsEnabled = canViewDelivery && hasAccessFeature(access, AGENTS_FLAG)

  return (
    <Page hub>
      <HomeHeader userName={displayName} orgName={orgName} />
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
    </Page>
  )
}
