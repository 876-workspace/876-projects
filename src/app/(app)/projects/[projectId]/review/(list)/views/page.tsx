import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Review views' }

export default async function ProjectReviewViewsPage() {
  await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
