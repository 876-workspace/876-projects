import type { Metadata } from 'next'
import { Suspense } from 'react'

import { UsageHistoryData } from '@/features/usage/history/usage-history-data'
import {
  historyView,
  type HistoryParams,
} from '@/features/usage/history/usage-history-query'
import { UsageHistorySkeleton } from '@/features/usage/history/usage-history-skeleton'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { AGENTS_FLAG } from '@/lib/features'

export const metadata: Metadata = { title: 'Usage history' }

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<HistoryParams>
}) {
  const access = await requireAppAccess({
    module: 'usage-dashboards',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  const { orgId } = await requireProjectsContext()
  return (
    <Suspense fallback={<UsageHistorySkeleton />}>
      <UsageHistoryData
        orgId={orgId}
        view={historyView(await searchParams, new Date())}
        canEditSettings={canAccess(access, 'settings.edit')}
        canOpenReports={canAccessModule(access, 'delivery')}
      />
    </Suspense>
  )
}
