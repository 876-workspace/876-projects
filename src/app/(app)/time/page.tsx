import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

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
import { HeaderTimer } from '@/features/time/components/header-timer'
import { TimePeriodNav } from '@/features/time/components/time-period-nav'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'

export const metadata: Metadata = { title: 'My time' }

const TIME_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Date' },
  { label: 'Project' },
  { label: 'Description' },
  { label: 'Duration' },
  { label: 'Billable' },
  { label: 'Status', cell: 'badge' },
]

type Props = {
  searchParams: Promise<{ from?: string; to?: string; entry?: string }>
}

export default async function TimePage({ searchParams }: Props) {
  redirectToHostedPage('/time', { searchParams: await searchParams })
  const access = await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { entry, from, to } = await searchParams
  const now = nowUnixSeconds()
  const period = resolveTimePeriod({ from, to }, now)
  const current = defaultTimePeriod(now)
  const canEdit = canAccess(access, 'projects.edit')

  let timerProjects: { id: string; name: string }[] = []
  if (canEdit) {
    try {
      const { projects } = await import('@/lib/clients/projects')
      const listed = await projects.projects.list(orgId, { limit: 100 })
      if (listed.data)
        timerProjects = listed.data.data.map((project) => ({
          id: project.id,
          name: project.name,
        }))
    } catch {
      timerProjects = []
    }
  }

  return (
    <Page>
      <ResourceToolbar
        title="My time"
        description="Entries and timesheets for the selected week."
        controls={
          canEdit ? (
            <>
              {timerProjects.length > 0 ? (
                <HeaderTimer projects={timerProjects} />
              ) : null}
              <Link
                href="/time/approvals"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Approvals
              </Link>
            </>
          ) : undefined
        }
        primaryLabel={canEdit ? 'Add entry' : undefined}
        primaryHref={
          canEdit
            ? `/time?from=${period.from}&to=${period.to}&entry=new`
            : undefined
        }
      />
      <div className="mb-4">
        <TimePeriodNav period={period} current={current} />
      </div>
      <Suspense fallback={<DataTableSkeleton columns={TIME_SKELETON_COLUMNS} />}>
        <MyTimeData
          orgId={orgId}
          userId={userId}
          period={period}
          entryParam={entry}
          canEdit={canEdit}
        />
      </Suspense>
    </Page>
  )
}
