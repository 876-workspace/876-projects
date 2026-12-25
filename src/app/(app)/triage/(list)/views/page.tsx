import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Triage views' }

export default async function TriageViewsPage() {
  await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  return <ManageListViews />
}
