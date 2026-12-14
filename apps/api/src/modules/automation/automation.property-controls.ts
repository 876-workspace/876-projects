import { createHash } from 'node:crypto'
import type { LayoutCondition } from '@876/projects/layout-rules'
import { getError } from '../../http/errors.js'

export const PROPERTY_EVENT = [
  'work-item.property-changed',
  'custom-record.property-changed',
] as const
export const RECORD_BUTTON_EVENT = 'custom-record.button-pressed'

function givenFields(condition: LayoutCondition): string[] {
  if (condition.op === 'equals' && typeof condition.value === 'string')
    return [condition.value]
  if (condition.op === 'in' && Array.isArray(condition.value))
    return condition.value
  return []
}

function validKey(value: string): boolean {
  return /^(?:cf:)?[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(value)
}

export function cleanChangedProperties(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(
      value.filter(
        (key): key is string => typeof key === 'string' && validKey(key)
      )
    ),
  ].slice(0, 100)
}

export function exactButtonModule(
  conditions: readonly LayoutCondition[]
): string | null {
  const matches = conditions.filter(
    (condition) => condition.fieldKey === 'module'
  )
  const scope = matches[0]
  return matches.length === 1 &&
    scope?.op === 'equals' &&
    typeof scope.value === 'string' &&
    /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(scope.value)
    ? scope.value
    : null
}

export function matchChangedProperties(
  conditions: readonly LayoutCondition[],
  changedProperties: string[]
): boolean {
  if (!changedProperties.length) return false
  return conditions
    .filter((condition) => condition.fieldKey === 'changedProperty')
    .every((condition) =>
      givenFields(condition).some((key) => changedProperties.includes(key))
    )
}

export function validatePropertyRule(
  trigger: string,
  conditions: readonly LayoutCondition[],
  actions: readonly { type: string }[]
) {
  const changed = conditions.filter(
    (condition) => condition.fieldKey === 'changedProperty'
  )
  const propertyEvent = (PROPERTY_EVENT as readonly string[]).includes(trigger)
  if (
    changed.some(
      (condition) =>
        !propertyEvent ||
        !givenFields(condition).length ||
        !givenFields(condition).every(validKey)
    )
  )
    return getError('projects/invalid-request', {
      param: 'conditions',
      description:
        'Changed property is supported on property-change rules and needs exact property keys.',
    })
  if (
    trigger === RECORD_BUTTON_EVENT &&
    (!exactButtonModule(conditions) ||
      !actions.length ||
      actions.some((action) => action.type !== 'set-field'))
  ) {
    return getError('projects/invalid-request', {
      param: 'actions',
      description:
        'Manual record buttons require one exact module key condition and only Set field actions.',
    })
  }
  return null
}

export function buttonRuleFingerprint(rule: {
  trigger: string
  projectId: string | null
  conditions: unknown
  actions: unknown
}) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        rule.trigger,
        rule.projectId,
        rule.conditions,
        rule.actions,
      ])
    )
    .digest('hex')
}

export function isInternalPropertyEvent(trigger: string) {
  return (
    trigger === RECORD_BUTTON_EVENT ||
    (PROPERTY_EVENT as readonly string[]).includes(trigger)
  )
}
