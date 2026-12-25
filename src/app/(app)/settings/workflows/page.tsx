import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

import { WorkflowList } from './_components/workflow-list.js'

export const metadata = { title: 'Workflows' }

export default async function WorkflowsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workItemTypes.list(orgId)

  return (
    <div className="flex min-w-0 flex-col">
      <WorkflowList types={result.data?.data ?? []} error={result.error} />
    </div>
  )
}
