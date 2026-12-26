import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Timesheet views' }

export default async function TimeApprovalsViewsPage() {
  await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  return <ManageListViews />
}
