import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { blankUiRule } from '@/lib/automation-mappers'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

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
      <p className="projects-eyebrow">
        <Link href="/settings/automation" className="hover:text-fg">
          Automation rules
        </Link>
      </p>
      <ProjectsPageHeader title="New rule" />
      <AutomationRuleForm mode="create" initial={blankUiRule()} />
    </div>
  )
}
