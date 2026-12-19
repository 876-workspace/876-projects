import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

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
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Automation rules</PageTitle>
          <p className="sr-only">Rules react to work events — created, updated, state changed — and run actions such as assigning, labeling, reminding, or notifying.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={[newAction('settings.automation', "/settings/automation/new", "New rule")]} />
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-4">
        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Automation rules could not be loaded"
          >
            {result.error.message}
          </Callout>
        ) : null}
        <AutomationRulesManager
          initial={result.data?.data ?? []}
          hrefBase="/settings/automation"
        />
      </div>
    </div>
  )
}
