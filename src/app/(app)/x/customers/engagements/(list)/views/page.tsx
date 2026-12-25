import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Engagement views' }

export default async function EngagementsViewsPage() {
  await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
