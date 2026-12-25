import type { Metadata } from 'next'

import { ManageListViews } from '@/features/lists/list-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Record views' }

export default async function ProjectModuleRecordViewsPage() {
  await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.view',
  })
  return <ManageListViews />
}
