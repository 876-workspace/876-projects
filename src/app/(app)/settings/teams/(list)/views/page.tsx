import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppPermission } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Team views' }

export default async function TeamViewsPage() {
  await requireAppPermission('projects.view')
  return <ManageListViews />
}
