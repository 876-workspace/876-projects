'use client'

import { ACTION_LABELS } from '@/features/automation/labels'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useState, type FormEvent } from 'react'

import { automationRulesClient } from '@/lib/client'
import type { ServiceAutomationTest } from '@/types/automations'
import { Badge } from '@/design-system/primitives/badge'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'

type Props = { ruleId: string; trigger?: string }

const ACTION_LABEL_FALLBACK: Record<string, string> = ACTION_LABELS

function actionLabel(type: string): string {
  return ACTION_LABEL_FALLBACK[type] ?? type
}

export function AutomationTestPanel({ ruleId, trigger }: Props) {
  const [properties, setProperties] = useState('')
  const propertyTrigger = trigger?.endsWith('.property-changed') === true
  const custom = trigger?.startsWith('custom-record.') === true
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
      ...(propertyTrigger
        ? {
            changedProperties: properties
              .split(',')
              .map((key) => key.trim())
              .filter(Boolean),
          }
        : {}),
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
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Test rule
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-fg-muted text-small">
          Dry-run this rule against a record without running its actions.
          Nothing is changed — the panel shows which conditions matched and
          which actions would run.
        </p>
        <form onSubmit={onTest} className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Label htmlFor="automation-test-subject">
              {custom ? 'Custom record ID' : 'Work item identifier'}
            </Label>
            <Input
              id="automation-test-subject"
              value={subjectId}
              onChange={(event) => setSubjectId(event.target.value)}
              placeholder={custom ? 'Custom record ID' : 'e.g. PROJ-123'}
            />
          </div>
          {propertyTrigger ? (
            <div className="min-w-48 flex-1">
              <Label htmlFor="automation-test-properties">
                Changed property keys
              </Label>
              <Input
                id="automation-test-properties"
                value={properties}
                onChange={(event) => setProperties(event.target.value)}
                placeholder="title, cf:severity"
              />
            </div>
          ) : null}
          <Button type="submit" variant="secondary" loading={pending}>
            Test
          </Button>
        </form>
        {error ? (
          <Callout tone="negative" role="alert" label="Dry run failed">
            {error.message}
          </Callout>
        ) : null}
        {result ? (
          <div
            data-slot="automation-test-result"
            className="border-line flex flex-col gap-3 rounded-[14px] border p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="dot"
                tone={result.matched ? 'positive' : 'neutral'}
              >
                {result.scheduledAt !== undefined
                  ? result.matched
                    ? 'Conditions match'
                    : 'Conditions do not match'
                  : result.matched
                    ? 'Would run'
                    : 'Would not run'}
              </Badge>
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
                      <Badge
                        variant="dot"
                        tone={condition.matched ? 'positive' : 'neutral'}
                      >
                        {condition.matched ? 'Matched' : 'Not matched'}
                      </Badge>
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
              {result.scheduledAt !== undefined ? (
                <p className="text-fg-muted text-caption">
                  {result.scheduledAt === null
                    ? 'No date is set on this record.'
                    : `Scheduled time (UTC): ${new Date(result.scheduledAt * 1000).toISOString()}`}
                </p>
              ) : null}
              {result.plannedActions.length === 0 ? (
                <p className="text-fg-muted text-caption">
                  No actions planned.
                </p>
              ) : (
                <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {result.plannedActions.map((action, index) => (
                    <li key={`${action.type}-${index}`}>
                      <Badge variant="dot" tone="info">
                        {actionLabel(action.type)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
