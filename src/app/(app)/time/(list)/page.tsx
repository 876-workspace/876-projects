import type { Metadata } from 'next'
import { Suspense } from 'react'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'

import { redirectToHostedPage } from '@/app-host/hosted-redirect'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page } from '@/design-system/layout/page'
import { serveListRows } from '@/features/lists/load-list'
import { TimeEntriesList } from '@/features/lists/time-entries-list'
import { todayEntryDate } from '@/features/time/components/time-entry-input'
import {
  defaultTimePeriod,
  resolveTimePeriod,
} from '@/features/time/components/time-period'
import { TimeWeek } from '@/features/time/components/time-week'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Time' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const single = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined

export default async function TimePage({ searchParams }: Props) {
  const search = await searchParams
  redirectToHostedPage('/time', { searchParams: search })
  const access = await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const canEdit = canAccess(access, 'projects.edit')
  const now = nowUnixSeconds()
  const served = await serveListRows('projects.time-entries', search)
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <TimeEntriesList
        served={served}
        userId={userId}
        today={todayEntryDate()}
        canEdit={canEdit}
        approvalsHref={canEdit ? '/time/approvals' : undefined}
        adding={search.entry === 'new'}
      >
        <Suspense fallback={<Skeleton className="h-16 w-full" />}>
          <TimeWeek
            orgId={orgId}
            userId={userId}
            period={resolveTimePeriod(
              { from: single(search.from), to: single(search.to) },
              now
            )}
            current={defaultTimePeriod(now)}
            canEdit={canEdit}
          />
        </Suspense>
      </TimeEntriesList>
    </Page>
  )
}
