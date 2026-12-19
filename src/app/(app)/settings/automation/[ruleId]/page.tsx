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
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageBack } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { IconTile } from '@/design-system/primitives/icon-tile'

import { AutomationRuleForm } from '../_components/automation-rule-form.js'
import { ProjectsAutomationRunTable } from './_components/automation-run-table.js'
import { AutomationTestPanel } from './_components/automation-test-panel.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Edit automation rule' }

type Props = { params: Promise<{ ruleId: string }> }

export default async function EditAutomationRulePage({ params }: Props) {
  await requireAppAccess({
    module: 'automation',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { ruleId } = await params
  const decodedId = decodeURIComponent(ruleId)

  const [rule, runs] = await Promise.all([
    projects.automationRules.retrieve(orgId, decodedId),
    projects.automationRules.listRuns(orgId, decodedId),
  ])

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
        {runs.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Runs could not be loaded"
          >
            {runs.error.message}
          </Callout>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Runs</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <ProjectsAutomationRunTable
                runs={(runs.data?.data ?? []).map((run) => ({
                  object: 'projects.automation-run' as const,
                  id: run.id,
                  ruleId: run.ruleId,
                  eventId: run.eventId,
                  status: run.status,
                  errorCode: run.errorCode,
                  attempt: run.attempt,
                  startedAt: run.startedAt,
                  finishedAt: run.finishedAt,
                }))}
              />
            </CardContent>
            <CardFooter className="text-fg-muted text-caption border-t">
              {`${(runs.data?.data ?? []).length} runs in this view`}
            </CardFooter>
          </Card>
        )}
      </div>
    </div>
  )
}
