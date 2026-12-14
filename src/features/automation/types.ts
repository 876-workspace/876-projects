import type { LayoutCondition } from '@876/projects/layout-rules'

import type { AutomationDateOffset } from '@876/projects/contracts'
/** Canonical automation and blueprint contracts for transitions, rules, and runs. */

type Transition = {
  id: string | null
  fromStateKey: string | null
  toStateKey: string
  name: string
  requiredPermission: string | null
  requiredFieldKeys: string[]
  fieldCriteria?: LayoutCondition[]
  requiresComment: boolean
}

type Blueprint = {
  object: 'projects.blueprint'
  workItemTypeId: string
  transitions: Transition[]
  updatedAt: number
}

type AutomationTrigger =
  | 'work-item.created'
  | 'work-item.updated'
  | 'work-item.property-changed'
  | 'custom-record.property-changed'
  | 'custom-record.button-pressed'
  | 'work-item.state-changed'
  | 'goal.completed'
  | 'due-date.approaching'
  | 'date-offset'
  | 'time-entry.submitted'
  | 'budget.threshold-reached'

type AutomationActionType =
  | 'no-action'
  | 'assign-github-actor'
  | 'set-field'
  | 'assign'
  | 'add-label'
  | 'remove-label'
  | 'create-reminder'
  | 'create-event'
  | 'notify'
  | 'call-webhook'
  | 'create-sub-item'
  | 'no-action'
  | 'assign-github-actor'

type AutomationAction = {
  type: AutomationActionType
  params: Record<string, string | number | boolean | null>
}

type AutomationCondition = {
  fieldKey: string
  op: string
  value?: string | string[]
}

type AutomationRule = {
  object: 'projects.automation-rule'
  id: string
  projectId: string | null
  name: string
  enabled: boolean
  trigger: AutomationTrigger
  dateOffset?: AutomationDateOffset | null
  conditions: AutomationCondition[]
  actions: AutomationAction[]
  hasWebhookSecret: boolean
  updatedAt: number
}

type AutomationRun = {
  object: 'projects.automation-run'
  id: string
  ruleId: string
  eventId: string
  status: 'succeeded' | 'failed' | 'skipped' | 'SHADOW_ONLY'
  errorCode: string | null
  attempt: number
  startedAt: number
  finishedAt: number | null
}

type ProjectNotification = {
  href?: string
  object: 'projects.notification'
  id: string
  subjectType: string
  subjectId: string
  title: string
  body: string | null
  read: boolean
  createdAt: number
}

export type {
  Transition,
  Blueprint,
  AutomationTrigger,
  AutomationActionType,
  AutomationAction,
  AutomationCondition,
  AutomationRule,
  AutomationRun,
  ProjectNotification,
}
