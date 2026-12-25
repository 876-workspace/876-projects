import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Update views' }

export default async function ProjectUpdateViewsPage() {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
