import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

import { AutomationRulesManager } from './_components/automation-rules-manager.js'

export const metadata = { title: 'Automation rules' }

export default async function AutomationPage() {
  await requireAppAccess({
    module: 'automation',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.automationRules.list(orgId)

  return (
    <div className="flex min-w-0 flex-col">
      <AutomationRulesManager
        initial={result.data?.data ?? []}
        hrefBase="/settings/automation"
        error={result.error}
      />
    </div>
  )
}
