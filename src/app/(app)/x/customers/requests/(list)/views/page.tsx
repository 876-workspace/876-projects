import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Client request views' }

export default async function ClientRequestsViewsPage() {
  await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
