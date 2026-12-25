import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Model views' }

export default async function ModelViewsPage() {
  await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  return <ManageListViews />
}
