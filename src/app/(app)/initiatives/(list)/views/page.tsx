import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Initiative views' }

export default async function InitiativeViewsPage() {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
