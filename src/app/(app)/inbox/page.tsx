import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapturesData } from '@/features/projects/components/captures-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Inbox' }

const INBOX_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Idea' },
  { label: 'Status', cell: 'badge' },
  { label: 'Project hint' },
]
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
    <Page>
      <ResourceToolbar
        titleView={
          <ViewHeading
            label="Inbox"
            paramKey="status"
            basePath="/inbox"
            defaultValue="inbox"
            value={status}
            views={[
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
        description="Capture now, triage into plans when ready."
      />
      <Suspense fallback={<DataTableSkeleton columns={INBOX_SKELETON_COLUMNS} />}>
        <CapturesData
          status={status === 'all' ? undefined : status}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
