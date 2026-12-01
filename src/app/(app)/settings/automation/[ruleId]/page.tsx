import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { serviceRuleToUi } from '@/lib/automation-mappers'
import { projects } from '@/lib/clients/projects'
import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { SparklesIcon } from '@/components/ui/icons'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusChip } from '@/design-system/data/status-dot'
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
        <p className="projects-eyebrow">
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
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="amber" variant="solid" size="xl">
            <SparklesIcon aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link href="/settings/automation" className="hover:text-fg">
            Automation rules
          </Link>
        }
        title={rule.data.name}
        status={
          rule.data.enabled ? undefined : (
            <StatusChip tone="neutral">Disabled</StatusChip>
          )
        }
        description="Edit automation rule"
      />
      <div className="flex min-w-0 flex-col gap-8">
        <AutomationRuleForm
          mode="edit"
          ruleId={rule.data.id}
          initial={serviceRuleToUi(rule.data)}
        />
        <AutomationTestPanel ruleId={rule.data.id} />
        {runs.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Runs could not be loaded"
          >
            {runs.error.message}
          </Callout>
        ) : (
          <ProjectsTableCard
            title="Runs"
            footer={`${(runs.data?.data ?? []).length} runs in this view`}
          >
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
          </ProjectsTableCard>
        )}
      </div>
    </div>
  )
}
