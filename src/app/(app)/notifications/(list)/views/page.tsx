import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Notification views' }

export default async function NotificationsViewsPage() {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
