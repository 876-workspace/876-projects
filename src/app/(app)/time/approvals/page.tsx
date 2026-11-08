import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

import { TimesheetApprovalsData } from '@/features/time/components/approvals-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'Time approvals' }

export default async function TimeApprovalsPage() {
  redirectToHostedPage('/time/approvals')
  await requireAppAccess({ module: 'time-tracking', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link href="/time" className="hover:text-fg">
            Time
          </Link>
        }
        title="Approvals"
        description="Submitted timesheets waiting for review."
      />
      <Suspense
        fallback={
          <ProjectsCard padding={false}>
            <ProjectsTableSkeleton rows={4} columns={2} />
          </ProjectsCard>
        }
      >
        <TimesheetApprovalsData orgId={orgId} userId={userId} />
      </Suspense>
    </div>
  )
}
