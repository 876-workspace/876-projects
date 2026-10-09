import type { Metadata } from 'next'
import { Suspense } from 'react'

import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { requireAppPermission } from '@/lib/auth/require-projects-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'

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

  return (
    <div className="mx-auto min-w-0 w-full max-w-[1600px] px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <HomeHeader
        user={{
          name: displayName,
          email: sessionUser?.email ?? '',
          avatar: sessionUser?.avatar ?? null,
        }}
        today={today}
        orgName={orgName}
      />
      <Suspense fallback={<HomeSkeleton />}>
        <HomeData canViewDelivery={canViewDelivery} />
      </Suspense>
      <Suspense fallback={null}>
        <DashboardWidgetsData />
      </Suspense>
    </div>
  )
}
