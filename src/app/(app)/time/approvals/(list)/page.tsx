import type { Metadata } from 'next'

import { redirectToHostedPage } from '@/app-host/hosted-redirect'
import { Page, PageBack } from '@/design-system/layout/page'
import { serveListRows } from '@/features/lists/load-list'
import { TimesheetsList } from '@/features/lists/timesheets-list'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Timesheets' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function TimeApprovalsPage({ searchParams }: Props) {
  redirectToHostedPage('/time/approvals')
  await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  const { userId } = await requireProjectsContext()
  const served = await serveListRows('projects.timesheets', await searchParams)
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <PageBack href="/time" label="Time" />
      <TimesheetsList served={served} userId={userId} />
    </Page>
  )
}
