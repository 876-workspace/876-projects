import { nowUnixSeconds } from '@876/core/timestamps'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  defaultTimePeriod,
  resolveTimePeriod,
} from '@/features/time/components/time-period'
import { MyTimeData } from '@/features/time/components/my-time-data'
import { TimePeriodNav } from '@/features/time/components/time-period-nav'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'My time' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string; entry?: string }>
}

export default async function TimePage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { entry, from, to } = await searchParams
  const now = nowUnixSeconds()
  const period = resolveTimePeriod({ from, to }, now)
  const current = defaultTimePeriod(now)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="My time"
        description="Entries and timesheets for the selected week."
        actions={
          canAccess(access, 'projects.edit') ? (
            <div className="flex items-center gap-2">
              <ProjectsButton href="/time/approvals" variant="ghost">
                Approvals
              </ProjectsButton>
              <ProjectsButton
                href={`/time?from=${period.from}&to=${period.to}&entry=new`}
              >
                Add entry
              </ProjectsButton>
            </div>
          ) : undefined
        }
      />
      <div className="my-4">
        <TimePeriodNav period={period} current={current} />
      </div>
      <Suspense
        fallback={
          <div className="border-line border-y">
            <ProjectsTableSkeleton rows={6} columns={6} />
          </div>
        }
      >
        <MyTimeData
          orgId={orgId}
          userId={userId}
          period={period}
          entryParam={entry}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
