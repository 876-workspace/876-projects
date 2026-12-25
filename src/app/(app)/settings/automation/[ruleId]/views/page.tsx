import type { Metadata } from 'next'

import { ListViewScope } from '@/features/lists/list-context'
import { ManageListViews } from '@/features/lists/list-section'
import { loadList } from '@/features/lists/load-list'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Run views' }

type Props = { params: Promise<{ ruleId: string }> }

export default async function AutomationRunViewsPage({ params }: Props) {
  await requireAppAccess({ module: 'automation', permission: 'settings.edit' })
  const { ruleId } = await params
  const id = decodeURIComponent(ruleId)
  const setup = await loadList('projects.automation-runs', { rule: id })
  return (
    <ListViewScope
      {...setup}
      basePath={`/settings/automation/${encodeURIComponent(id)}`}
    >
      <ManageListViews />
    </ListViewScope>
  )
}
