import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Decision views' }

export default async function ProjectDecisionViewsPage() {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
