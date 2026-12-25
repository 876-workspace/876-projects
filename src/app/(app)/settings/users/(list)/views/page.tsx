import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppPermission } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'User views' }

export default async function UserViewsPage() {
  await requireAppPermission('members.view')
  return <ManageListViews />
}
