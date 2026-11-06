import { nowUnixSeconds } from '../../platform/timestamps.js'
import { DAY_SECONDS } from './templates.schemas.js'
import type {
  TemplateBudgetDefault,
  TemplateCustomFieldDefinition,
  TemplateDefinition,
  TemplateDependency,
  TemplateProjectSettings,
  TemplateWorkItem,
} from './templates.schemas.js'

export type CaptureProjectInput = {
  description: string | null
  status: string
  health: string
  startDate: number | null
  targetDate: number | null
  updateCadence?: string | null
  labelNames?: string[]
  pinnedResources?: Array<{
    url: string
    title?: string
    position?: number
  }>
  defaultSavedViews?: Array<{
    name: string
    description?: string | null
    subjectType?: 'issue' | 'project' | 'initiative'
    filters?: unknown
    display?: Record<string, unknown>
    position?: number
  }>
  billingMethod?: string | null
  billingCurrency?: string | null
  billingFixedFeeAmount?: number | null
}

export type CaptureGoalInput = {
  id: string
  key: string
  name: string
  description: string | null
  startDate: number | null
  targetDate: number | null
  position: number
}

export type CaptureTaskListInput = {
  id: string
  goalId: string | null
  name: string
  description: string | null
  startDate: number | null
  targetDate: number | null
  position: number
}

export type CaptureIssueInput = {
  id: string
  identifier: string
  title: string
  description: string | null
  stateKey: string
  typeKey: string
  priority: string
  estimate: number | null
  labelNames: string[]
  goalId: string | null
  taskListId: string | null
  parentIssueId: string | null
  plannedStartDate: number | null
  plannedFinishDate: number | null
  plannedDurationMinutes: number | null
  dueDate: number | null
  customFieldKeys: string[]
}

export type CaptureDependencyInput = {
  predecessorIssueId: string
  successorIssueId: string
  type: string
  lagMinutes: number
}

export type CaptureBudgetInput = {
  scope: string
  goalId: string | null
  amountMinor: number | null
  hours: number | null
  thresholdPercent: number
  periodStart: number | null
  periodEnd: number | null
}

export type CaptureCustomFieldInput = {
  key: string
  label: string
  fieldType: string
  options: Array<{ key: string; label: string }>
  required: boolean
  description: string | null
  typeKeys: string[]
}

export type CaptureInputs = {
  project: CaptureProjectInput
  goals: CaptureGoalInput[]
  taskLists: CaptureTaskListInput[]
  issues: CaptureIssueInput[]
  dependencies: CaptureDependencyInput[]
  budgets: CaptureBudgetInput[]
  customFields: CaptureCustomFieldInput[]
  now?: number
}

export function offsetDays(anchor: number, timestamp: number): number {
  return Math.round((timestamp - anchor) / DAY_SECONDS)
}

function spanDays(
  anchor: number,
  start: number | null,
  end: number | null
): number | undefined {
  if (start === null || end === null) return undefined
  return Math.max(0, offsetDays(anchor, end) - offsetDays(anchor, start))
}

export function anchorStartFor(
  project: CaptureProjectInput,
  goals: CaptureGoalInput[],
  taskLists: CaptureTaskListInput[],
  issues: CaptureIssueInput[],
  budgets: CaptureBudgetInput[],
  now?: number
): number {
  if (project.startDate !== null) return project.startDate
  const candidates: number[] = []
  for (const goal of goals) {
    if (goal.startDate !== null) candidates.push(goal.startDate)
  }
  for (const list of taskLists) {
    if (list.startDate !== null) candidates.push(list.startDate)
  }
  for (const issue of issues) {
    if (issue.plannedStartDate !== null) candidates.push(issue.plannedStartDate)
    if (issue.dueDate !== null) candidates.push(issue.dueDate)
  }
  for (const budget of budgets) {
    if (budget.periodStart !== null) candidates.push(budget.periodStart)
  }
  if (candidates.length === 0) return now ?? nowUnixSeconds()
  return Math.min(...candidates)
}

function toProjectSettings(
  project: CaptureProjectInput
): TemplateProjectSettings {
  return {
    description: project.description,
    status: project.status as TemplateProjectSettings['status'],
    health: project.health as TemplateProjectSettings['health'],
    ...(project.updateCadence
      ? {
          updateCadence:
            project.updateCadence as TemplateProjectSettings['updateCadence'],
        }
      : {}),
    ...(project.labelNames !== undefined
      ? { labels: [...project.labelNames].sort() }
      : {}),
    ...(project.pinnedResources !== undefined
      ? { pinnedResources: project.pinnedResources }
      : {}),
    ...(project.defaultSavedViews !== undefined
      ? { defaultSavedViews: project.defaultSavedViews }
      : {}),
    billingMethod:
      project.billingMethod as TemplateProjectSettings['billingMethod'],
    currency: project.billingCurrency ?? undefined,
    fixedFeeAmount: project.billingFixedFeeAmount ?? undefined,
  }
}

/**
 * Builds a versioned template definition from live project rows.
 *
 * The capture inputs carry no user ids, comments, attachments, or time
 * entries by construction, so none of them can leak into the definition.
 * Cross-project dependencies and user-scoped budgets reference rows outside
 * the captured project and are left out for the same reason.
 */
export function captureDefinition(inputs: CaptureInputs): TemplateDefinition {
  const anchor = anchorStartFor(
    inputs.project,
    inputs.goals,
    inputs.taskLists,
    inputs.issues,
    inputs.budgets,
    inputs.now
  )

  const orderedGoals = [...inputs.goals].sort(
    (a, b) => a.position - b.position || (a.key < b.key ? -1 : 1)
  )
  const goalRefById = new Map<string, string>()
  const goals = orderedGoals.map((goal) => {
    const ref = `goal-${goal.key}`
    goalRefById.set(goal.id, ref)
    return {
      ref,
      key: goal.key,
      name: goal.name,
      description: goal.description,
      startOffsetDays:
        goal.startDate === null
          ? undefined
          : offsetDays(anchor, goal.startDate),
      durationDays: spanDays(anchor, goal.startDate, goal.targetDate),
      position: goal.position,
    }
  })

  const orderedLists = [...inputs.taskLists].sort(
    (a, b) => a.position - b.position || (a.name < b.name ? -1 : 1)
  )
  const taskListRefById = new Map<string, string>()
  const taskLists = orderedLists.map((list, index) => {
    const ref = `task-list-${index + 1}`
    taskListRefById.set(list.id, ref)
    return {
      ref,
      name: list.name,
      description: list.description,
      goalRef: list.goalId
        ? (goalRefById.get(list.goalId) ?? null)
        : null,
      startOffsetDays:
        list.startDate === null
          ? undefined
          : offsetDays(anchor, list.startDate),
      durationDays: spanDays(anchor, list.startDate, list.targetDate),
      position: list.position,
    }
  })

  const orderedIssues = [...inputs.issues].sort((a, b) =>
    a.identifier < b.identifier ? -1 : a.identifier > b.identifier ? 1 : 0
  )
  const itemRefById = new Map<string, string>()
  orderedIssues.forEach((issue, index) => {
    itemRefById.set(issue.id, `work-item-${index + 1}`)
  })
  const workItems: TemplateWorkItem[] = orderedIssues.map((issue) => ({
    ref: itemRefById.get(issue.id) as string,
    title: issue.title,
    description: issue.description,
    typeKey: issue.typeKey,
    stateKey: issue.stateKey,
    priority: issue.priority as TemplateWorkItem['priority'],
    estimate: issue.estimate,
    labels: [...issue.labelNames].sort(),
    goalRef: issue.goalId
      ? (goalRefById.get(issue.goalId) ?? null)
      : null,
    taskListRef: issue.taskListId
      ? (taskListRefById.get(issue.taskListId) ?? null)
      : null,
    parentRef: issue.parentIssueId
      ? (itemRefById.get(issue.parentIssueId) ?? null)
      : null,
    startOffsetDays:
      issue.plannedStartDate === null
        ? undefined
        : offsetDays(anchor, issue.plannedStartDate),
    dueOffsetDays:
      issue.dueDate === null ? undefined : offsetDays(anchor, issue.dueDate),
    durationDays:
      issue.plannedDurationMinutes === null
        ? spanDays(anchor, issue.plannedStartDate, issue.plannedFinishDate)
        : Math.max(0, Math.round(issue.plannedDurationMinutes / 1440)),
  }))

  const dependencies: TemplateDependency[] = inputs.dependencies
    .filter(
      (link) =>
        itemRefById.has(link.predecessorIssueId) &&
        itemRefById.has(link.successorIssueId) &&
        link.predecessorIssueId !== link.successorIssueId
    )
    .map((link) => ({
      fromRef: itemRefById.get(link.predecessorIssueId) as string,
      toRef: itemRefById.get(link.successorIssueId) as string,
      type: link.type as TemplateDependency['type'],
      lagDays: Math.max(0, Math.round(link.lagMinutes / 1440)),
    }))

  const usedFieldKeys = new Set<string>()
  for (const issue of inputs.issues) {
    for (const key of issue.customFieldKeys) usedFieldKeys.add(key)
  }
  const customFieldDefinitions: TemplateCustomFieldDefinition[] =
    inputs.customFields
      .filter((field) => usedFieldKeys.has(field.key))
      .map((field) => ({
        key: field.key,
        label: field.label,
        fieldType:
          field.fieldType as TemplateCustomFieldDefinition['fieldType'],
        options: field.options,
        required: field.required,
        description: field.description,
        typeKeys: field.typeKeys,
      }))

  const budgetDefaults: TemplateBudgetDefault[] = inputs.budgets
    .filter(
      (budget) => budget.scope === 'project' || budget.scope === 'goal'
    )
    .filter((budget) =>
      budget.scope === 'project'
        ? true
        : budget.goalId !== null &&
          goalRefById.has(budget.goalId)
    )
    .map((budget) => ({
      scope: budget.scope as TemplateBudgetDefault['scope'],
      goalRef:
        budget.scope === 'goal' && budget.goalId !== null
          ? (goalRefById.get(budget.goalId) ?? null)
          : null,
      amountMinor: budget.amountMinor,
      hours: budget.hours,
      thresholdPercent: budget.thresholdPercent,
      periodStartOffsetDays:
        budget.periodStart === null
          ? null
          : offsetDays(anchor, budget.periodStart),
      periodEndOffsetDays:
        budget.periodEnd === null ? null : offsetDays(anchor, budget.periodEnd),
    }))

  return {
    schemaVersion: 1,
    project: toProjectSettings(inputs.project),
    goals,
    taskLists,
    workItems,
    dependencies,
    customFieldDefinitions,
    budgetDefaults,
  }
}
