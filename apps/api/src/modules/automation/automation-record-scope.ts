import { matchesConditions, type LayoutCondition, type LayoutValues } from '@876/projects/layout-rules'
import { getError } from '../../http/errors.js'
import { isDevelopmentTrigger } from './automation.development.js'

function isScopeField(key: string): boolean {
  return key === 'layoutId' || key === 'recordType'
}

export function needsLayoutScope(conditions: readonly LayoutCondition[]): boolean {
  return conditions.some((condition) => condition.fieldKey === 'layoutId')
}

function isSupportedScopeCondition(condition: LayoutCondition): boolean {
  const value = condition.value
  if (condition.op === 'equals') return typeof value === 'string' && value.trim() !== ''
  return condition.op === 'in' && Array.isArray(value) && value.length > 0 &&
    value.every((entry) => typeof entry === 'string' && entry.trim() !== '')
}

export function validateRecordScope(trigger: string, conditions: readonly LayoutCondition[]) {
  for (const condition of conditions) {
    if (!isScopeField(condition.fieldKey)) continue
    if (isDevelopmentTrigger(trigger) || !isSupportedScopeCondition(condition) ||
        (condition.fieldKey === 'layoutId' &&
         (trigger === 'time-entry.submitted' || trigger === 'budget.threshold-reached'))) {
      return getError('projects/invalid-request', {
        param: 'conditions',
        description: 'Record scope requires a supported record trigger and an exact or one-of match with a value.',
      })
    }
  }
  return null
}

export function matchesAutomationConditions(conditions: readonly LayoutCondition[], values: LayoutValues): boolean {
  return conditions.every((condition) =>
    (!isScopeField(condition.fieldKey) ||
      (typeof values[condition.fieldKey] === 'string' && isSupportedScopeCondition(condition))) &&
    matchesConditions([condition], values)
  )
}
