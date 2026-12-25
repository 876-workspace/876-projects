import type { Metadata } from 'next'

import { ManageIssueViews } from '@/features/projects/issues/issues-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Issue views' }

export default async function ProjectIssueViewsPage() {
  await requireAppAccess({ module: 'issues', permission: 'issues.view' })
  return <ManageIssueViews />
}
