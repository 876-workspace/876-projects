import type {
  AutomationAction as UiAutomationAction,
  AutomationCondition as UiAutomationCondition,
  AutomationRule as UiAutomationRule,
  AutomationTrigger as UiAutomationTrigger,
  Blueprint as UiBlueprint,
  Transition as UiTransition,
} from '@/features/automation/types'

import type {
  AutomationActionInput,
  AutomationConditionOp,
  AutomationTriggerInput,
  ServiceAutomationRule,
  ServiceBlueprint,
  ServiceBlueprintInput,
  ServiceRuleInput,
} from '@/types/automations'

const TRIGGER_VALUES: readonly string[] = [
  'work-item.created',
  'work-item.updated',
  'work-item.property-changed',
  'custom-record.property-changed',
  'custom-record.button-pressed',
  'work-item.state-changed',
  'goal.completed',
  'due-date.approaching',
  'date-offset',
  'time-entry.submitted',
  'budget.threshold-reached',
]

const CONDITION_OP_VALUES: readonly string[] = [
  'equals',
  'not-equals',
  'in',
  'is-empty',
  'is-not-empty',
]

export function toAutomationTrigger(value: string): AutomationTriggerInput {
  if (TRIGGER_VALUES.includes(value)) return value as AutomationTriggerInput
  return 'work-item.created'
}

function toConditionOp(value: string): AutomationConditionOp {
  if (CONDITION_OP_VALUES.includes(value)) return value as AutomationConditionOp
  return 'equals'
}

function textParam(
  params: Record<string, string | number | boolean | null>,
  key: string
): string {
  const value = params[key]
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  return ''
}

function numberParam(
  params: Record<string, string | number | boolean | null>,
  key: string
): number {
  const value = params[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

function setFieldValue(
  params: UiAutomationAction['params']
): Extract<AutomationActionInput, { type: 'set-field' }>['value'] {
  if (params.valueEncoding !== 'json') return params.value ?? null
  let value: unknown
  try {
    value = JSON.parse(String(params.value ?? 'null'))
  } catch {
    throw new Error(
      'Set field JSON must be a number, boolean, null, string, or list of strings.'
    )
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (Array.isArray(value) && value.every((entry) => typeof entry === 'string'))
  )
    return value
  throw new Error(
    'Set field JSON must be a number, boolean, null, string, or list of strings.'
  )
}

export function uiActionToService(
  action: UiAutomationAction
): AutomationActionInput {
  const params = action.params
  switch (action.type) {
    case 'no-action':
      return { type: 'no-action' }
    case 'assign-github-actor':
      return {
        type: 'assign-github-actor',
        ...(params['overwrite'] === true ? { overwrite: true } : {}),
      }
    case 'set-field':
      return {
        type: 'set-field',
        fieldKey: textParam(params, 'fieldKey'),
        value: setFieldValue(params),
      }
    case 'assign':
      return {
        type: 'assign',
        userId: textParam(params, 'assigneeId') || textParam(params, 'userId'),
      }
    case 'add-label':
      return { type: 'add-label', label: textParam(params, 'label') }
    case 'remove-label':
      return { type: 'remove-label', label: textParam(params, 'label') }
    case 'create-reminder': {
      const days = numberParam(params, 'daysFromNow')
      const title = textParam(params, 'title')
      return {
        type: 'create-reminder',
        ...(title ? { title } : {}),
        offsetMinutesBeforeDue: Math.max(0, Math.round(days * 1440)),
      }
    }
    case 'create-event':
      return {
        type: 'create-event',
        title: textParam(params, 'title'),
        ...(typeof params.description === 'string' ||
        params.description === null
          ? { description: params.description }
          : {}),
        ...(typeof params.endsAt === 'number' || params.endsAt === null
          ? { endsAt: params.endsAt }
          : {}),
        ...(typeof params.startsAt === 'number'
          ? { startsAt: params.startsAt }
          : { daysFromNow: numberParam(params, 'daysFromNow') }),
      }
    case 'notify':
      return {
        type: 'notify',
        userId: textParam(params, 'userId'),
        title: textParam(params, 'message') || textParam(params, 'title'),
      }
    case 'call-webhook':
      return { type: 'call-webhook', url: textParam(params, 'url') }
    case 'create-sub-item':
      return { type: 'create-sub-item', title: textParam(params, 'title') }
    case 'no-action':
      return { type: 'no-action' }
    case 'assign-github-actor':
      return {
        type: 'assign-github-actor',
        overwrite: Boolean(params.overwrite),
      }
  }
}

export function serviceActionToUi(
  action: AutomationActionInput
): UiAutomationAction {
  switch (action.type) {
    case 'set-field': {
      const value = action.value
      return {
        type: 'set-field',
        params: {
          fieldKey: action.fieldKey,
          value: typeof value === 'string' ? value : JSON.stringify(value),
          ...(typeof value === 'string' ? {} : { valueEncoding: 'json' }),
        },
      }
    }
    case 'assign':
      return { type: 'assign', params: { assigneeId: action.userId } }
    case 'add-label':
      return { type: 'add-label', params: { label: action.label } }
    case 'remove-label':
      return { type: 'remove-label', params: { label: action.label } }
    case 'create-reminder':
      return {
        type: 'create-reminder',
        params: {
          title: action.title ?? '',
          daysFromNow:
            action.offsetMinutesBeforeDue == null
              ? 0
              : Math.max(0, Math.round(action.offsetMinutesBeforeDue / 1440)),
        },
      }
    case 'create-event': {
      const { type, ...params } = action
      return { type, params }
    }
    case 'notify':
      return {
        type: 'notify',
        params: { userId: action.userId, message: action.title },
      }
    case 'call-webhook':
      return { type: 'call-webhook', params: { url: action.url } }
    case 'create-sub-item':
      return { type: 'create-sub-item', params: { title: action.title } }
    case 'no-action':
      return { type: 'no-action', params: {} }
    case 'assign-github-actor':
      return {
        type: 'assign-github-actor',
        params: { overwrite: action.overwrite ?? false },
      }
  }
}

function serviceConditionToUi(condition: {
  fieldKey: string
  op: string
  value?: string | string[]
}): UiAutomationCondition {
  if (condition.op === 'is-empty' || condition.op === 'is-not-empty')
    return { fieldKey: condition.fieldKey, op: condition.op }
  return {
    fieldKey: condition.fieldKey,
    op: condition.op,
    value: condition.value,
  }
}

export function serviceRuleToUi(rule: ServiceAutomationRule): UiAutomationRule {
  return {
    object: 'projects.automation-rule',
    id: rule.id,
    projectId: rule.projectId,
    name: rule.name,
    enabled: rule.enabled,
    trigger: toAutomationTrigger(rule.trigger) as UiAutomationTrigger,
    ...(rule.dateOffset ? { dateOffset: rule.dateOffset } : {}),
    conditions: rule.conditions.map(serviceConditionToUi),
    actions: rule.actions.map(serviceActionToUi),
    hasWebhookSecret: rule.hasWebhookSecret,
    updatedAt: rule.updatedAt,
  }
}

export function uiRuleToServiceInput(
  rule: UiAutomationRule,
  overrides?: { projectId?: string | null }
): ServiceRuleInput {
  return {
    projectId:
      overrides && 'projectId' in overrides
        ? overrides.projectId
        : rule.projectId,
    name: rule.name,
    enabled: rule.enabled,
    trigger: toAutomationTrigger(rule.trigger),
    ...(rule.dateOffset && rule.trigger === 'date-offset'
      ? { dateOffset: rule.dateOffset }
      : {}),
    conditions: rule.conditions.map((condition) => ({
      fieldKey: condition.fieldKey,
      op: toConditionOp(condition.op),
      ...(condition.value === undefined ? {} : { value: condition.value }),
    })),
    actions: rule.actions.map(uiActionToService),
  }
}

export function blankUiRule(): UiAutomationRule {
  return {
    object: 'projects.automation-rule',
    id: 'new',
    projectId: null,
    name: '',
    enabled: true,
    trigger: 'work-item.created',
    conditions: [],
    actions: [{ type: 'notify', params: { userId: '', message: '' } }],
    hasWebhookSecret: false,
    updatedAt: 0,
  }
}

export function serviceBlueprintToUi(blueprint: ServiceBlueprint): UiBlueprint {
  return {
    object: 'projects.blueprint',
    workItemTypeId: blueprint.workItemTypeId,
    transitions: blueprint.transitions.map((transition) => ({
      id: transition.id,
      fromStateKey: transition.fromStateKey,
      toStateKey: transition.toStateKey,
      name: transition.name,
      requiredPermission: transition.requiredPermission,
      requiredFieldKeys: transition.requiredFieldKeys,
      ...(transition.fieldCriteria
        ? { fieldCriteria: transition.fieldCriteria }
        : {}),
      requiresComment: transition.requiresComment,
    })),
    updatedAt: blueprint.updatedAt ?? 0,
  }
}

export function uiTransitionsToServiceInput(
  transitions: UiTransition[]
): ServiceBlueprintInput {
  return {
    transitions: transitions.map((transition) => ({
      fromStateKey: transition.fromStateKey,
      toStateKey: transition.toStateKey,
      name: transition.name,
      requiredPermission: transition.requiredPermission,
      requiredFieldKeys: transition.requiredFieldKeys,
      ...(transition.fieldCriteria
        ? { fieldCriteria: transition.fieldCriteria }
        : {}),
      requiresComment: transition.requiresComment,
    })),
  }
}
