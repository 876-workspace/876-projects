import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Goal views' }

export default async function GoalViewsPage() {
  await requireAppAccess({
    module: 'goals',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
