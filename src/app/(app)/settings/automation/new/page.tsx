import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { blankUiRule } from '@/lib/automation-mappers'
import {
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { AutomationRuleForm } from '../_components/automation-rule-form.js'

export const metadata = { title: 'New automation rule' }

export default async function NewAutomationRulePage() {
  await requireAppAccess({
    module: 'automation',
    permission: 'settings.edit',
  })
  await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/automation" label="Automation rules" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/automation" className="hover:text-fg">
          Automation rules
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New rule</PageTitle>
      </PageHeader>
      <AutomationRuleForm mode="create" initial={blankUiRule()} />
    </div>
  )
}
