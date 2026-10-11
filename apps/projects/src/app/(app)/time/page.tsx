import { nowUnixSeconds } from '@876/core/timestamps'
import type { Metadata } from 'next'
import Link from 'next/link'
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
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'My time' }

type Props = {
  searchParams: Promise<{ from?: string; to?: string; entry?: string }>
}

export default async function TimePage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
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
            <Link
              href="/time/approvals"
              className="focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Approvals
            </Link>
          ) : undefined
        }
      />
      <TimePeriodNav period={period} current={current} />
      <Suspense
        fallback={
          <ProjectsCard padding={false}>
            <ProjectsTableSkeleton rows={6} columns={6} />
          </ProjectsCard>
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
