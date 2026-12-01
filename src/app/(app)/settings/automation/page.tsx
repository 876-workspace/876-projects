import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

import { AutomationRulesManager } from './_components/automation-rules-manager.js'
import { buttonVariants } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import Link from 'next/link'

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
          <Link href={'/settings/automation/new'} className={buttonVariants()}>
            New rule
          </Link>
        }
      />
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
  )
}
