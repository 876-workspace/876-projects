import type { Metadata } from 'next'
import { Suspense } from 'react'

import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { requireAppPermission } from '@/lib/auth/require-projects-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'

import { DashboardWidgetsData } from './_components/dashboard-widgets-data'
import { HomeData, HomeSkeleton } from './_components/home-data'
import { HomeHeader } from './_components/home-header'
import { ActiveNowData } from '@/features/delivery/components/active-now-data'

export const metadata: Metadata = {
  title: 'Home',
  description: 'Projects, issues, and the work this organization is tracking.',
}

export default async function HomePage() {
  const access = await requireAppPermission('dashboard.view')
  const { orgId, orgName } = await requireProjectsContext()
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
  const nowSeconds = Math.floor(new Date().getTime() / 1000)

  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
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
        <HomeData nowSeconds={nowSeconds} />
      </Suspense>
      {canAccessModule(access, 'delivery') &&
      canAccess(access, 'delivery.view') ? (
        <section className="mt-10 flex flex-col gap-3">
          <h2 className="px-1 text-[1.25rem] font-bold tracking-tight">
            Active now
          </h2>
          <Suspense fallback={null}>
            <ActiveNowData orgId={orgId} limit={5} />
          </Suspense>
        </section>
      ) : null}
      <Suspense fallback={null}>
        <DashboardWidgetsData />
      </Suspense>
    </div>
  )
}
