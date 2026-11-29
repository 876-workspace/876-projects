'use client'

import { ACTION_LABELS } from '@/features/automation/labels'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useState, type FormEvent } from 'react'

import { automationRulesClient } from '@/lib/client'
import type { ServiceAutomationTest } from '@/types/automations'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type Props = { ruleId: string }

const ACTION_LABEL_FALLBACK: Record<string, string> = ACTION_LABELS

function actionLabel(type: string): string {
  return ACTION_LABEL_FALLBACK[type] ?? type
}

export function AutomationTestPanel({ ruleId }: Props) {
  const [subjectId, setSubjectId] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [result, setResult] = useState<ServiceAutomationTest | null>(null)

  async function onTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || subjectId.trim() === '') return
    setPending(true)
    setError(null)
    setResult(null)
    const response = await automationRulesClient.test(ruleId, {
      subjectId: subjectId.trim(),
    })
    setPending(false)
    if (response.error || !response.data) {
      setError({
        code: response.error?.code ?? 'projects/automation-test-failed',
        message:
          response.error?.message ?? 'The dry run could not be completed.',
      })
      return
    }
    setResult(response.data)
  }

  return (
    <ProjectsCard className="flex flex-col gap-3">
      <ProjectsSectionHeading title="Test rule" />
      <p className="text-fg-muted text-small">
        Dry-run this rule against a work item identifier. Nothing is changed —
        the panel shows which conditions matched and which actions would run.
      </p>
      <form onSubmit={onTest} className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <ProjectsFieldLabel htmlFor="automation-test-subject">
            Work item identifier
          </ProjectsFieldLabel>
          <ProjectsInput
            id="automation-test-subject"
            value={subjectId}
            onChange={(event) => setSubjectId(event.target.value)}
            placeholder="e.g. PROJ-123"
          />
        </div>
        <ProjectsButton type="submit" variant="secondary" disabled={pending}>
          {pending ? 'Testing…' : 'Test'}
        </ProjectsButton>
      </form>
      {error ? (
        <ProjectsNotice title="Dry run failed" description={error.message} />
      ) : null}
      {result ? (
        <div
          data-slot="automation-test-result"
          className="border-line flex flex-col gap-3 rounded-[14px] border p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <StatusDot tone={result.matched ? 'positive' : 'neutral'}>
              {result.matched ? 'Would run' : 'Would not run'}
            </StatusDot>
            <span className="text-fg-muted text-caption">
              {result.subjectType} · {result.subjectId}
            </span>
          </div>
          <div>
            <h3 className="text-fg text-small mb-1 font-medium">
              Matched conditions
            </h3>
            {result.conditions.length === 0 ? (
              <p className="text-fg-muted text-caption">
                No conditions — the rule matches every trigger event.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {result.conditions.map((condition, index) => (
                  <li
                    key={`${condition.fieldKey}-${index}`}
                    data-slot="automation-test-condition"
                    data-matched={condition.matched ? 'true' : 'false'}
                    className="text-caption flex flex-wrap items-center gap-2"
                  >
                    <StatusDot
                      tone={condition.matched ? 'positive' : 'neutral'}
                    >
                      {condition.matched ? 'Matched' : 'Not matched'}
                    </StatusDot>
                    <span className="text-fg font-mono">
                      {condition.fieldKey}
                    </span>
                    <span className="text-fg-muted">{condition.op}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-fg text-small mb-1 font-medium">
              Planned actions
            </h3>
            {result.plannedActions.length === 0 ? (
              <p className="text-fg-muted text-caption">No actions planned.</p>
            ) : (
              <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
                {result.plannedActions.map((action, index) => (
                  <li key={`${action.type}-${index}`}>
                    <StatusDot tone="info">
                      {actionLabel(action.type)}
                    </StatusDot>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </ProjectsCard>
  )
}
