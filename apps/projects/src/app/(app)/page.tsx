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
import { LIVE_DELIVERY_FLAG } from '@/lib/features'

import { DashboardWidgetsData } from './_components/dashboard-widgets-data'
import { HomeData, HomeSkeleton } from './_components/home-data'
import { HomeHeader } from './_components/home-header'

export const metadata: Metadata = {
  title: 'Home',
  description: 'Projects, issues, and the work this organization is tracking.',
}

export default async function HomePage() {
  const access = await requireAppPermission('dashboard.view')
  const { orgName } = await requireProjectsContext()
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  const session = await getAuthSession()
  const sessionUser = isSignedSession(session) ? session.user : null
  const displayName = sessionUser
    ? [sessionUser.firstName, sessionUser.lastName].filter(Boolean).join(' ') ||
      sessionUser.email
    : 'User'
  const canViewDelivery =
    canAccessModule(access, 'delivery') && canAccess(access, 'delivery.view')
  const liveDeliveryEnabled =
    canViewDelivery && hasAccessFeature(access, LIVE_DELIVERY_FLAG)

  return (
    <div className="projects-page min-w-0">
      <HomeHeader userName={displayName} today={today} orgName={orgName} />
      <Suspense fallback={<HomeSkeleton />}>
        <HomeData
          canViewDelivery={canViewDelivery}
          liveDeliveryEnabled={liveDeliveryEnabled}
        />
      </Suspense>
      <Suspense fallback={null}>
        <DashboardWidgetsData />
      </Suspense>
    </div>
  )
}
