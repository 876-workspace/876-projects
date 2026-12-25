import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { serviceRuleToUi } from '@/lib/automation-mappers'
import { projects } from '@/lib/clients/projects'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { SparklesIcon } from '@/components/ui/icons'
import { PageBack } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { IconTile } from '@/design-system/primitives/icon-tile'

import { AutomationRuleForm } from '../_components/automation-rule-form.js'
import { AutomationRunsList } from '@/features/lists/automation-runs-list'
import { ListViewScope } from '@/features/lists/list-context'
import { loadList, serveListRows } from '@/features/lists/load-list'
import { AutomationTestPanel } from './_components/automation-test-panel.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Edit automation rule' }

type Props = {
  params: Promise<{ ruleId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function EditAutomationRulePage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({
    module: 'automation',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { ruleId } = await params
  const decodedId = decodeURIComponent(ruleId)

  const rule = await projects.automationRules.retrieve(orgId, decodedId)

  if (rule.error?.code === 'projects/automation-rule-not-found') notFound()
  if (rule.error || !rule.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageBack href="/settings/automation" label="Automation rules" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/settings/automation" className="hover:text-fg">
            Automation rules
          </Link>
        </p>
        <Callout
          tone="negative"
          role="alert"
          label="The rule could not be loaded"
        >
          {rule.error?.message ?? 'The rule could not be loaded.'}
        </Callout>
      </div>
    )

  const scope = { rule: rule.data.id }
  const [setup, served] = await Promise.all([
    loadList('projects.automation-runs', scope),
    serveListRows('projects.automation-runs', await searchParams, scope),
  ])

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/automation" label="Automation rules" />
      <>
        <RecordDetail.Header
          media={
            <IconTile tone="amber" variant="solid" size="xl">
              <SparklesIcon aria-hidden="true" />
            </IconTile>
          }
          title={rule.data.name}
          meta={[
            <Link
              key="parent"
              href="/settings/automation"
              className="hover:text-fg"
            >
              Automation rules
            </Link>,
            rule.data.enabled ? undefined : (
              <Badge key="status" tone="neutral">
                Disabled
              </Badge>
            ),
          ]}
        />
        <div className="text-body text-fg-body">Edit automation rule</div>
      </>
      <div className="flex min-w-0 flex-col gap-8">
        <AutomationRuleForm
          mode="edit"
          ruleId={rule.data.id}
          initial={serviceRuleToUi(rule.data)}
        />
        <AutomationTestPanel
          ruleId={rule.data.id}
          trigger={rule.data.trigger}
        />
        <ListViewScope
          {...setup}
          basePath={`/settings/automation/${encodeURIComponent(rule.data.id)}`}
        >
          <AutomationRunsList served={served} />
        </ListViewScope>
      </div>
    </div>
  )
}
