import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import type { Metadata } from 'next'
import { createElement, Suspense } from 'react'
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
import { TimePeriodNav } from '@/features/time/components/time-period-nav'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageTitle } from '@/design-system/layout/page'
import { CheckCircle } from '@/components/ui/icons'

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

/** The approvals queue, a secondary action beside Add entry. */
const APPROVALS_ACTION: PageAction = {
  id: 'time.approvals',
  kind: 'link',
  href: '/time/approvals',
  label: 'Approvals',
  icon: createElement(CheckCircle, { 'aria-hidden': true }),
  placement: 'secondary',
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

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>My time</PageTitle>
          <p className="sr-only">
            Entries and timesheets for the selected week.
          </p>
        </PageHeader.Title>
        <PageHeader.Actions
          actions={
            canEdit
              ? [
                  newAction(
                    'time',
                    `/time?from=${period.from}&to=${period.to}&entry=new`,
                    'Add entry'
                  ),
                  APPROVALS_ACTION,
                ]
              : []
          }
        />
      </PageHeader.Root>
      <div className="mb-4">
        <TimePeriodNav period={period} current={current} />
      </div>
      <Suspense
        fallback={<DataTableSkeleton columns={TIME_SKELETON_COLUMNS} />}
      >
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
