import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapturesData } from '@/features/projects/components/captures-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSegmentedControl } from '@/design-system/primitives/projects-segmented-control'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'Inbox' }
type Props = { searchParams: Promise<{ status?: string }> }

export default async function InboxPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const selected = (await searchParams).status
  const status =
    selected === 'promoted' || selected === 'discarded' || selected === 'all'
      ? selected
      : 'inbox'
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Inbox"
        description="Capture now, triage into plans when ready."
        actions={
          <ProjectsSegmentedControl
            ariaLabel="Filter by capture status"
            value={status}
            options={[
              { value: 'inbox', label: 'Inbox', href: '/inbox' },
              {
                value: 'promoted',
                label: 'Promoted',
                href: '/inbox?status=promoted',
              },
              {
                value: 'discarded',
                label: 'Discarded',
                href: '/inbox?status=discarded',
              },
              { value: 'all', label: 'All', href: '/inbox?status=all' },
            ]}
          />
        }
      />
      <div className="mt-4">
        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={6} columns={3} />
            </ProjectsCard>
          }
        >
          <CapturesData
            status={status === 'all' ? undefined : status}
            canEdit={canAccess(access, 'projects.edit')}
          />
        </Suspense>
      </div>
    </div>
  )
}
