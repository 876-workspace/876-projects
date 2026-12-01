import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import type { Metadata } from 'next'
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
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'

export const metadata: Metadata = { title: 'My time' }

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
    <div className="projects-page">
      <ProjectsPageHeader
        title="My time"
        description="Entries and timesheets for the selected week."
        actions={
          canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {timerProjects.length > 0 ? (
                <HeaderTimer projects={timerProjects} />
              ) : null}
              <Link
                href={'/time/approvals'}
                className={buttonVariants({ variant: 'ghost' })}
              >
                Approvals
              </Link>
              <Link
                href={`/time?from=${period.from}&to=${period.to}&entry=new`}
                className={buttonVariants()}
              >
                Add entry
              </Link>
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
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}
