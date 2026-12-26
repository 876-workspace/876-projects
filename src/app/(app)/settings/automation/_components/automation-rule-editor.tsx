'use client'

import { useState } from 'react'
import type { AutomationDateOffset } from '@876/projects/contracts'
import { DateOffsetFields } from '@/features/automation/date-offset-fields'

import { ACTION_LABELS, TRIGGER_LABELS } from '@/features/automation/labels'
import type {
  AutomationAction,
  AutomationActionType,
  AutomationCondition,
  AutomationRule,
  AutomationTrigger,
} from '@/features/automation/types'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'

export type AutomationRuleEditorProps = {
  initial: AutomationRule
}

type ConditionDraft = { fieldKey: string; op: string; value: string }

type ActionDraft = {
  type: AutomationActionType
  params: Record<string, string | number | boolean | null>
}

type ParamFieldSpec = {
  key: string
  label: string
  kind: 'text' | 'number' | 'checkbox' | 'encoding'
  placeholder?: string
}

const CONDITION_OPS = [
  { value: 'equals', label: 'equals' },
  { value: 'not-equals', label: 'not equals' },
  { value: 'in', label: 'is one of' },
  { value: 'is-empty', label: 'is empty' },
  { value: 'is-not-empty', label: 'is not empty' },
] as const

const ACTION_TYPES = Object.keys(ACTION_LABELS) as AutomationActionType[]

const ACTION_PARAM_SPECS: Record<AutomationActionType, ParamFieldSpec[]> = {
  'no-action': [],
  'assign-github-actor': [
    {
      key: 'overwrite',
      label: 'Overwrite existing assignee',
      kind: 'checkbox',
    },
  ],
  'set-field': [
    { key: 'fieldKey', label: 'Field key', kind: 'text' },
    { key: 'valueEncoding', label: 'Value format', kind: 'encoding' },
    { key: 'value', label: 'Value', kind: 'text' },
  ],
  assign: [{ key: 'assigneeId', label: 'Assignee ID', kind: 'text' }],
  'add-label': [{ key: 'label', label: 'Label', kind: 'text' }],
  'remove-label': [{ key: 'label', label: 'Label', kind: 'text' }],
  'create-reminder': [
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'daysFromNow', label: 'Days from now', kind: 'number' },
  ],
  'create-event': [
    { key: 'title', label: 'Title', kind: 'text' },
    { key: 'daysFromNow', label: 'Days from now', kind: 'number' },
  ],
  notify: [
    { key: 'userId', label: 'User ID', kind: 'text' },
    { key: 'message', label: 'Message', kind: 'text' },
  ],
  'call-webhook': [{ key: 'url', label: 'URL', kind: 'text' }],
  'create-sub-item': [{ key: 'title', label: 'Title', kind: 'text' }],
}

function domId(...parts: string[]): string {
  return parts.join('-').replace(/[^a-zA-Z0-9_-]/g, '-')
}

function splitValues(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
}

function conditionToDraft(condition: AutomationCondition): ConditionDraft {
  const value = Array.isArray(condition.value)
    ? condition.value.join(', ')
    : (condition.value ?? '')
  return { fieldKey: condition.fieldKey, op: condition.op, value }
}

function draftToCondition(draft: ConditionDraft): AutomationCondition {
  if (draft.op === 'is-empty' || draft.op === 'is-not-empty')
    return { fieldKey: draft.fieldKey, op: draft.op }
  if (draft.op === 'in')
    return {
      fieldKey: draft.fieldKey,
      op: draft.op,
      value: splitValues(draft.value),
    }
  return { fieldKey: draft.fieldKey, op: draft.op, value: draft.value }
}

function actionToDraft(action: AutomationAction): ActionDraft {
  return { type: action.type, params: { ...action.params } }
}

function defaultParams(type: AutomationActionType): ActionDraft['params'] {
  const params: Record<string, string | number | boolean | null> = {}
  for (const spec of ACTION_PARAM_SPECS[type]) {
    params[spec.key] =
      spec.kind === 'number' ? 0 : spec.kind === 'checkbox' ? false : ''
  }
  return params
}

/**
 * Projects-owned automation rule editor. Edits trigger, conditions, and
 * actions and posts the rule as JSON in a `rule` field. The webhook secret
 * travels in its own `webhookSecret` password input so a blank value keeps
 * the stored secret.
 */
export function ProjectsAutomationRuleEditor({
  initial,
}: AutomationRuleEditorProps) {
  const [name, setName] = useState(initial.name)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [trigger, setTrigger] = useState<AutomationTrigger>(initial.trigger)
  const [dateOffset, setDateOffset] = useState<AutomationDateOffset>(
    initial.dateOffset ?? { field: 'issue.dueDate', days: -3 }
  )
  function selectTrigger(next: AutomationTrigger) {
    if (next === 'date-offset' && trigger !== next) setEnabled(false)
    setTrigger(next)
  }
  const [conditions, setConditions] = useState<ConditionDraft[]>(() =>
    initial.conditions.map(conditionToDraft)
  )
  const [actions, setActions] = useState<ActionDraft[]>(() =>
    initial.actions.map(actionToDraft)
  )

  const rule: AutomationRule = {
    object: 'projects.automation-rule',
    id: initial.id,
    projectId: initial.projectId,
    name,
    enabled,
    trigger,
    ...(trigger === 'date-offset' ? { dateOffset } : {}),
    conditions: conditions.map(draftToCondition),
    actions: actions.map((action) => ({
      type: action.type,
      params: { ...action.params },
    })),
    hasWebhookSecret: initial.hasWebhookSecret,
    updatedAt: initial.updatedAt,
  }
  const serialized = JSON.stringify(rule)
  const showsWebhookSecret = actions.some(
    (action) => action.type === 'call-webhook'
  )

  function updateCondition(index: number, patch: Partial<ConditionDraft>) {
    setConditions((current) =>
      current.map((condition, position) =>
        position === index ? { ...condition, ...patch } : condition
      )
    )
  }

  function removeCondition(index: number) {
    setConditions((current) =>
      current.filter((_, position) => position !== index)
    )
  }

  function updateActionParam(
    index: number,
    key: string,
    value: string | number | boolean | null
  ) {
    setActions((current) =>
      current.map((action, position) =>
        position === index
          ? { ...action, params: { ...action.params, [key]: value } }
          : action
      )
    )
  }

  function changeActionType(index: number, type: AutomationActionType) {
    setActions((current) =>
      current.map((action, position) =>
        position === index ? { type, params: defaultParams(type) } : action
      )
    )
  }

  function removeAction(index: number) {
    setActions((current) => current.filter((_, position) => position !== index))
  }

  return (
    <div data-slot="automation-rule-editor" className="flex flex-col gap-6">
      <input type="hidden" name="rule" value={serialized} readOnly />

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Rule
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <Label htmlFor="automation-rule-name">Name</Label>
              <Input
                id="automation-rule-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="automation-rule-trigger">Trigger</Label>
              <NativeSelect
                id="automation-rule-trigger"
                value={trigger}
                onChange={(event) =>
                  selectTrigger(event.target.value as AutomationTrigger)
                }
              >
                {(Object.keys(TRIGGER_LABELS) as AutomationTrigger[]).map(
                  (value) => (
                    <option key={value} value={value}>
                      {TRIGGER_LABELS[value]}
                    </option>
                  )
                )}
              </NativeSelect>
            </div>
            <label
              htmlFor="automation-rule-enabled"
              className="text-fg text-caption flex h-8 cursor-pointer items-center gap-2 font-medium"
            >
              <input
                id="automation-rule-enabled"
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
                className="border-line-strong accent-primary size-4 cursor-pointer rounded"
              />
              Enabled
            </label>
          </div>
        </CardContent>
      </Card>

      {trigger === 'date-offset' ? (
        <DateOffsetFields value={dateOffset} onChange={setDateOffset} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Conditions
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setConditions((current) => [
                  ...current,
                  { fieldKey: '', op: 'equals', value: '' },
                ])
              }
            >
              Add condition
            </Button>
          </div>

          {trigger.endsWith('.property-changed') ? (
            <p className="text-fg-muted text-small">
              Match changedProperty using equals or is one of. Use a property
              key such as title, state or cf:severity.
            </p>
          ) : trigger === 'custom-record.button-pressed' ? (
            <p className="text-fg-muted text-small">
              Match module with an exact module key. List Set field actions in
              the order they should run.
            </p>
          ) : null}

          {conditions.length === 0 ? (
            <p className="text-fg-muted text-small">
              No conditions. The rule runs on every trigger event.
            </p>
          ) : null}

          {conditions.map((condition, index) => (
            <div
              key={index}
              data-slot="automation-rule-condition"
              className="flex flex-wrap items-end gap-2"
            >
              <div>
                <Label htmlFor={domId('condition', String(index), 'field')}>
                  Field
                </Label>
                <Input
                  id={domId('condition', String(index), 'field')}
                  aria-label={`Condition field ${index + 1}`}
                  className="w-40"
                  value={condition.fieldKey}
                  onChange={(event) =>
                    updateCondition(index, { fieldKey: event.target.value })
                  }
                />
              </div>
              <div>
                <Label htmlFor={domId('condition', String(index), 'op')}>
                  Operator
                </Label>
                <NativeSelect
                  id={domId('condition', String(index), 'op')}
                  aria-label={`Condition operator ${index + 1}`}
                  value={condition.op}
                  onChange={(event) =>
                    updateCondition(index, { op: event.target.value })
                  }
                >
                  {CONDITION_OPS.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {condition.op === 'is-empty' ||
              condition.op === 'is-not-empty' ? null : (
                <div>
                  <Label htmlFor={domId('condition', String(index), 'value')}>
                    Value
                  </Label>
                  <Input
                    id={domId('condition', String(index), 'value')}
                    aria-label={`Condition value ${index + 1}`}
                    className="w-40"
                    value={condition.value}
                    onChange={(event) =>
                      updateCondition(index, { value: event.target.value })
                    }
                  />
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => removeCondition(index)}
              >
                Remove
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Actions
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setActions((current) => [
                  ...current,
                  { type: 'set-field', params: defaultParams('set-field') },
                ])
              }
            >
              Add action
            </Button>
          </div>

          {actions.length === 0 ? (
            <p className="text-fg-muted text-small">No actions yet.</p>
          ) : null}

          {actions.map((action, index) => (
            <div
              key={index}
              data-slot="automation-rule-action"
              className="border-line flex flex-col gap-3 rounded-[14px] border p-3"
            >
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <Label htmlFor={domId('action', String(index), 'type')}>
                    Action
                  </Label>
                  <NativeSelect
                    id={domId('action', String(index), 'type')}
                    aria-label={`Action ${index + 1} type`}
                    value={action.type}
                    onChange={(event) =>
                      changeActionType(
                        index,
                        event.target.value as AutomationActionType
                      )
                    }
                  >
                    {ACTION_TYPES.map((value) => (
                      <option key={value} value={value}>
                        {ACTION_LABELS[value]}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => removeAction(index)}
                >
                  Remove
                </Button>
              </div>

              <div className="flex flex-wrap items-end gap-2">
                {ACTION_PARAM_SPECS[action.type].map((spec) => {
                  if (
                    spec.key === 'daysFromNow' &&
                    typeof action.params.startsAt === 'number'
                  ) {
                    return null
                  }
                  const raw = action.params[spec.key]
                  if (spec.kind === 'checkbox') {
                    const id = domId('action', String(index), spec.key)
                    return (
                      <label
                        key={spec.key}
                        htmlFor={id}
                        className="text-fg text-caption flex h-8 cursor-pointer items-center gap-2 font-medium"
                      >
                        <input
                          id={id}
                          type="checkbox"
                          checked={raw === true}
                          onChange={(event) =>
                            updateActionParam(
                              index,
                              spec.key,
                              event.target.checked
                            )
                          }
                          className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                        />
                        {spec.label}
                      </label>
                    )
                  }
                  if (spec.kind === 'encoding') {
                    const id = domId('action', String(index), spec.key)
                    return (
                      <div key={spec.key}>
                        <Label htmlFor={id}>{spec.label}</Label>
                        <NativeSelect
                          id={id}
                          value={raw === 'json' ? 'json' : 'text'}
                          onChange={(event) =>
                            updateActionParam(
                              index,
                              spec.key,
                              event.target.value
                            )
                          }
                        >
                          <option value="text">Text</option>
                          <option value="json">JSON literal</option>
                        </NativeSelect>
                      </div>
                    )
                  }
                  if (spec.kind === 'number') {
                    return (
                      <div key={spec.key}>
                        <Label
                          htmlFor={domId('action', String(index), spec.key)}
                        >
                          {spec.label}
                        </Label>
                        <Input
                          id={domId('action', String(index), spec.key)}
                          aria-label={`Action ${index + 1} ${spec.label}`}
                          className="w-32"
                          inputMode="numeric"
                          value={
                            raw === null || raw === undefined ? '' : String(raw)
                          }
                          onChange={(event) => {
                            const text = event.target.value
                            if (text === '') {
                              updateActionParam(index, spec.key, null)
                              return
                            }
                            const parsed = Number(text)
                            updateActionParam(
                              index,
                              spec.key,
                              Number.isFinite(parsed) ? parsed : text
                            )
                          }}
                        />
                      </div>
                    )
                  }
                  return (
                    <div key={spec.key} className="min-w-40 flex-1">
                      <Label htmlFor={domId('action', String(index), spec.key)}>
                        {spec.label}
                      </Label>
                      <Input
                        id={domId('action', String(index), spec.key)}
                        aria-label={`Action ${index + 1} ${spec.label}`}
                        placeholder={spec.placeholder}
                        value={
                          raw === null || raw === undefined ? '' : String(raw)
                        }
                        onChange={(event) =>
                          updateActionParam(index, spec.key, event.target.value)
                        }
                      />
                    </div>
                  )
                })}
              </div>

              {action.type === 'call-webhook' ? (
                <p className="text-fg-muted text-caption">
                  The secret is set below. Blank keeps the existing secret.
                </p>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      {showsWebhookSecret ? (
        <Card>
          <CardContent>
            <Label htmlFor="automation-rule-webhook-secret">
              Webhook secret
            </Label>
            <Input
              id="automation-rule-webhook-secret"
              name="webhookSecret"
              type="password"
              autoComplete="new-password"
              placeholder="Leave blank to keep the existing secret"
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
