import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapturesData } from '@/features/projects/components/captures-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { resolveListView } from '@/lib/personalization/list-view'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Inbox' }

const INBOX_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Idea' },
  { label: 'Status', cell: 'badge' },
  { label: 'Project hint' },
]

const INBOX_STATUS_VIEWS = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'promoted', label: 'Promoted' },
  { value: 'discarded', label: 'Discarded' },
  { value: 'all', label: 'All' },
] as const

type InboxStatus = 'inbox' | 'promoted' | 'discarded'
type Props = { searchParams: Promise<{ status?: string }> }

export default async function InboxPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const selected = (await searchParams).status
  const resolved = await resolveListView(
    'inbox.status',
    selected,
    INBOX_STATUS_VIEWS,
    'inbox'
  )
  const queryStatus: InboxStatus | undefined =
    resolved.value === 'all' ? undefined : (resolved.value as InboxStatus)
  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading
            titleDropdown
            label="Inbox"
            basePath="/inbox"
            defaultValue="inbox"
            resource="inbox.status"
            initialPreference={resolved.preference}
            value={resolved.value}
            views={INBOX_STATUS_VIEWS}
          />

          <p className="sr-only">Capture now, triage into plans when ready.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense
        fallback={<DataTableSkeleton columns={INBOX_SKELETON_COLUMNS} />}
      >
        <CapturesData
          status={queryStatus}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
