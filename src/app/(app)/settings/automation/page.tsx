import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Automation rules"
        description="Rules react to work events — created, updated, state changed — and run actions such as assigning, labeling, reminding, or notifying."
        actions={
          <ProjectsButton href="/settings/automation/new">
            New rule
          </ProjectsButton>
        }
      />
      {result.error ? (
        <ProjectsNotice
          title="Automation rules could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <AutomationRulesManager
        initial={result.data?.data ?? []}
        hrefBase="/settings/automation"
      />
    </div>
  )
}
