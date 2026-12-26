import { createHash } from 'node:crypto'
import {
  automationDateOffsetSchema,
  type NotificationReason,
  type NotificationState,
} from '@876/projects/contracts'
import { getPostDisplayTitle } from '@876/projects/post-display-title'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ListPayload } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  sealWebhookSecret,
  type SealedValue,
} from '../../platform/secure-field.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  type LayoutCondition,
  type LayoutValues,
} from '@876/projects/layout-rules'
import * as finance from '../finance/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import { computeDateOffsetTime, DATE_OFFSET_TRIGGER, dateOffsetSubject, isDateOffsetActionSupported } from './date-offset.js'
import { sweepDateOffsets } from './date-offset.repository.js'
import * as repository from './automation.repository.js'
import { matchesAutomationConditions, needsLayoutScope, validateRecordScope } from './automation-record-scope.js'
import { buttonRuleFingerprint, cleanChangedProperties, exactButtonModule, matchChangedProperties, PROPERTY_EVENT, RECORD_BUTTON_EVENT, validatePropertyRule } from './automation.property-controls.js'
import { isNotificationEnabled } from './notification-preferences.service.js'
import {
  NEEDS_ACTION_REASONS,
  reasonForKind,
  snoozeElapsed,
} from './notification-reasons.js'
import type { OutboxWriter } from './automation.repository.js'
import {
  serializeAutomationRule,
  serializeAutomationRun,
  serializeNotification,
  type NotificationRow,
  type SerializedAutomationRule,
  type SerializedAutomationRun,
  type SerializedNotification,
  type SerializedNotificationGroup,
} from './automation.serializers.js'
import type {
  AutomationTrigger,
  CreateRuleBody,
  PreviewRuleBody,
  TestRuleBody,
  UpdateRuleBody,
} from './automation.schemas.js'
import {
  isDevelopmentTrigger,
  selectDevelopmentRule,
  validateDevelopmentConditions,
  isNoAction,
  type DevelopmentConditions,
  type DevelopmentRuleInput,
  type RuleSelection,
} from './automation.development.js'
import {
  buildSubjectSnapshot,
  triggerSubjectType,
} from './automation.subjects.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export const DUE_APPROACHING_WINDOW_SECONDS = 3 * 24 * 3600

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { tenant, error: null }
    : { tenant: null, error: getError('projects/tenant-not-found') }
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue
}

/**
 * Appends an automation outbox row through another module's transaction
 * client so the event commits atomically with the mutation it describes.
 * Emitting the event outside that transaction would risk describing state
 * that never committed.
 */
export async function appendOutboxEvent(
  client: OutboxWriter,
  input: {
    tenantId: string
    type: AutomationTrigger
    subjectType:
      'work-item' | 'goal' | 'time-entry' | 'budget' | 'custom-record'
    subjectId: string
    payload: Record<string, unknown>
    causationDepth?: number
  }
): Promise<void> {
  await repository.appendOutboxEvent(client, {
    id: generateId('automationEvent'),
    tenantId: input.tenantId,
    type: input.type,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    payload: toJson(input.payload),
    causationDepth: input.causationDepth ?? 0,
    createdAt: now(),
  })
}

/** Development fields only make sense on development.* triggers, and are checked at save. */
function validateDevelopmentRule(input: {
  trigger: string
  mode?: string
  teamId?: string | null
  priority?: number
  developmentConditions?: DevelopmentConditions
  actions: ReadonlyArray<{ type: string }>
}): ProjectsError | null {
  const invalid = (param: string, description: string) =>
    getError('projects/invalid-request', { param, description })
  const development = isDevelopmentTrigger(input.trigger)
  const hasBranchFields =
    input.developmentConditions !== undefined &&
    Object.keys(input.developmentConditions).length > 0
  if (!development) {
    if (input.mode === 'shadow')
      return invalid('mode', 'Shadow mode applies to development triggers only.')
    if (hasBranchFields || input.teamId)
      return invalid(
        'developmentConditions',
        'Branch conditions and team scope apply to development triggers only.'
      )
    if (input.actions.some((action) => action.type === 'no-action' || action.type === 'assign-github-actor'))
      return invalid('actions', 'This action applies to development triggers only.')
    return null
  }
  if (
    input.actions.some((action) => action.type === 'no-action') &&
    input.actions.length > 1
  )
    return invalid('actions', 'A no-action rule cannot have other actions.')
  if (input.developmentConditions) {
    const checked = validateDevelopmentConditions(input.developmentConditions)
    if (!checked.ok)
      return invalid(
        `developmentConditions.${checked.field}`,
        `Invalid branch pattern: ${checked.reason}.`
      )
  }
  return null
}

export function toDevelopmentRule(row: {
  id: string
  projectId: string | null
  teamId?: string | null
  enabled: boolean
  mode?: string
  priority?: number
  createdAt: bigint | number
  trigger: string
  developmentConditions?: unknown
  actions: unknown
}): DevelopmentRuleInput {
  return {
    id: row.id,
    projectId: row.projectId,
    teamId: row.teamId ?? null,
    enabled: row.enabled,
    mode: row.mode === 'shadow' ? 'shadow' : 'active',
    priority: row.priority ?? 0,
    createdAt: Number(row.createdAt),
    trigger: row.trigger,
    developmentConditions: (row.developmentConditions ?? {}) as DevelopmentConditions,
    actions: Array.isArray(row.actions)
      ? (row.actions as Array<{ type: string }>)
      : [],
  }
}

function ruleConditions(row: { conditions: unknown }): LayoutCondition[] {
  return Array.isArray(row.conditions)
    ? (row.conditions as LayoutCondition[])
    : []
}

type RecordAutomationTarget = {
  id: string
  moduleKey: string
  projectId: string | null
}

function validButtonRule(
  rule: Awaited<ReturnType<typeof repository.retrieveRule>>,
  record: RecordAutomationTarget,
) {
  const actions = rule?.actions
  return !!rule && rule.enabled && rule.trigger === RECORD_BUTTON_EVENT &&
    (rule.projectId === null || rule.projectId === record.projectId) &&
    exactButtonModule(ruleConditions(rule)) === record.moduleKey &&
    Array.isArray(actions) && actions.length > 0 &&
    actions.every((action) => action !== null && typeof action === 'object' &&
      !Array.isArray(action) && action.type === 'set-field')
}

/** Caller first resolves the record through its own role and project write guard. */
export async function listRecordAutomationButtons(tenantId: string, record: RecordAutomationTarget) {
  const rules = await repository.listRecordButtonRules(tenantId, record.projectId)
  return rules.filter((rule) => validButtonRule(rule, record)).slice(0, 50)
    .map(({ id, name }) => ({ id, name }))
}

export async function queueRecordAutomationButton(input: {
  organizationId: string
  tenantId: string
  record: RecordAutomationTarget
  roleKeys: string[]
  actorUserId: string | null
  ruleId: string
  requestId: string
}): Promise<ServiceResult<{ queued: true }>> {
  const rule = await repository.retrieveRule(input.tenantId, input.ruleId)
  if (!rule || !validButtonRule(rule, input.record)) return {
    data: null, error: getError('projects/automation-rule-not-found'),
  }
  const eventDigest = createHash('sha256').update(JSON.stringify([
    input.tenantId, input.record.id, input.ruleId, input.actorUserId, input.requestId,
  ])).digest('hex')
  await repository.queueRecordButtonEvent({
    id: `aevt_${eventDigest}`,
    tenantId: input.tenantId,
    subjectId: input.record.id,
    subjectType: 'custom-record',
    type: RECORD_BUTTON_EVENT,
    payload: toJson({
      organizationId: input.organizationId, projectId: input.record.projectId,
      ruleId: input.ruleId, buttonFingerprint: buttonRuleFingerprint(rule),
      actorUserId: input.actorUserId, roleKeys: input.roleKeys,
    }),
    causationDepth: 0,
    createdAt: now(),
  })
  return { data: { queued: true }, error: null }
}

export async function listRules(
  organizationId: string
): Promise<ServiceResult<SerializedAutomationRule[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rows = await repository.listRules(resolved.tenant.id)
  return { data: rows.map(serializeAutomationRule), error: null }
}

function validateDateOffsetRule(input: {
  trigger: string
  dateOffset?: unknown
  teamId?: string | null
  actions: readonly { type: string }[]
}) {
  if (input.trigger !== DATE_OFFSET_TRIGGER)
    return input.dateOffset == null ? null : getError('projects/invalid-request', { param: 'dateOffset' })
  const config = automationDateOffsetSchema.safeParse(input.dateOffset)
  if (!config.success)
    return getError('projects/invalid-request', { param: 'dateOffset', description: 'Choose a record date and a whole-day offset between -365 and 365.' })
  if (input.teamId && dateOffsetSubject(config.data.field) !== 'work-item')
    return getError('projects/invalid-request', { param: 'teamId', description: 'Goal and Project dates use a project or workspace scope, not an Issue Team scope.' })
  if (input.actions.some((action) => !isDateOffsetActionSupported(action.type, config.data.field)))
    return getError('projects/invalid-request', { param: 'actions', description: 'Project and Goal dates can send in-app notifications. Issue dates also support field, assignee and label changes.' })
  return null
}

/** `savedByUserId` is the verified session user, or null when no person is saving. */
export async function createRule(
  organizationId: string,
  body: CreateRuleBody,
  savedByUserId: string | null
): Promise<ServiceResult<SerializedAutomationRule>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const invalid =
    validateDevelopmentRule(body) ??
    validateRecordScope(body.trigger, body.conditions ?? []) ??
    validatePropertyRule(body.trigger, body.conditions ?? [], body.actions) ??
    validateDateOffsetRule(body)
  if (invalid) return { data: null, error: invalid }
  const development = isDevelopmentTrigger(body.trigger)
  const ruleId = generateId('automationRule')
  let sealed: SealedValue | null = null
  if (body.webhookSecret) {
    try {
      sealed = await sealWebhookSecret(
        resolved.tenant.id,
        ruleId,
        body.webhookSecret
      )
    } catch {
      return {
        data: null,
        error: getError('projects/internal-error'),
      }
    }
  }
  const timestamp = now()
  const row = await repository.createRule({
    id: ruleId,
    tenantId: resolved.tenant.id,
    projectId: body.projectId ?? null,
    name: body.name,
    enabled: body.enabled ?? (!development && body.trigger !== DATE_OFFSET_TRIGGER),
    // New development rules observe first: they record SHADOW_ONLY runs and
    // change nothing until someone switches them to active.
    mode: body.mode ?? (development ? 'shadow' : 'active'),
    priority: body.priority ?? 0,
    teamId: body.teamId ?? null,
    developmentConditions: toJson(body.developmentConditions ?? {}),
    trigger: body.trigger,
    ...(body.dateOffset ? { dateOffset: toJson(body.dateOffset) } : {}),
    conditions: toJson(body.conditions ?? []),
    actions: toJson(body.actions),
    webhookSecret: sealed ? toJson({ ...sealed }) : null,
    savedByUserId,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeAutomationRule(row), error: null }
}

export async function retrieveRule(
  organizationId: string,
  id: string
): Promise<ServiceResult<SerializedAutomationRule>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await repository.retrieveRule(resolved.tenant.id, id)
  if (!row)
    return {
      data: null,
      error: getError('projects/automation-rule-not-found'),
    }
  return { data: serializeAutomationRule(row), error: null }
}

export async function updateRule(
  organizationId: string,
  id: string,
  body: UpdateRuleBody,
  savedByUserId: string | null
): Promise<ServiceResult<SerializedAutomationRule>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveRule(resolved.tenant.id, id)
  if (!existing)
    return {
      data: null,
      error: getError('projects/automation-rule-not-found'),
    }
  const trigger = body.trigger ?? existing.trigger
  const dateOffset = body.dateOffset !== undefined
    ? body.dateOffset
    : trigger === DATE_OFFSET_TRIGGER ? existing.dateOffset : null
  const merged = {
    trigger,
    dateOffset,
    mode: body.mode ?? existing.mode,
    teamId: body.teamId !== undefined ? body.teamId : existing.teamId,
    developmentConditions:
      body.developmentConditions ??
      ((existing.developmentConditions ?? {}) as DevelopmentConditions),
    actions: body.actions ?? (Array.isArray(existing.actions) ? (existing.actions as Array<{ type: string }>) : []),
  }
  const invalid =
    validateDevelopmentRule(merged) ??
    validateRecordScope(merged.trigger, body.conditions ?? ruleConditions(existing)) ??
    validatePropertyRule(merged.trigger, body.conditions ?? ruleConditions(existing), merged.actions) ??
    validateDateOffsetRule(merged)
  if (invalid) return { data: null, error: invalid }
  let sealed: SealedValue | null | undefined
  if (body.webhookSecret !== undefined) {
    if (body.webhookSecret === null) sealed = null
    else {
      try {
        sealed = await sealWebhookSecret(
          resolved.tenant.id,
          existing.id,
          body.webhookSecret
        )
      } catch {
        return { data: null, error: getError('projects/internal-error') }
      }
    }
  }
  const row = await repository.updateRule(existing.id, {
    ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.mode !== undefined ? { mode: body.mode } : {}),
    ...(body.priority !== undefined ? { priority: body.priority } : {}),
    ...(body.teamId !== undefined ? { teamId: body.teamId } : {}),
    ...(body.developmentConditions !== undefined
      ? { developmentConditions: toJson(body.developmentConditions) }
      : {}),
    ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
    ...(body.trigger !== undefined ? { trigger: body.trigger } : {}),
    ...(body.dateOffset !== undefined || trigger !== existing.trigger
      ? { dateOffset: dateOffset == null ? null : toJson(dateOffset) } : {}),
    ...(body.conditions !== undefined
      ? { conditions: toJson(body.conditions) }
      : {}),
    ...(body.actions !== undefined ? { actions: toJson(body.actions) } : {}),
    ...(sealed !== undefined
      ? { webhookSecret: sealed ? toJson({ ...sealed }) : null }
      : {}),
    // Replaced on every save, so a rule never runs as someone who has not seen
    // what it now does.
    savedByUserId,
    updatedAt: now(),
  })
  return { data: serializeAutomationRule(row), error: null }
}

export async function removeRule(
  organizationId: string,
  id: string
): Promise<
  ServiceResult<{
    object: 'projects.automation-rule'
    id: string
    deleted: true
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveRule(resolved.tenant.id, id)
  if (!existing)
    return {
      data: null,
      error: getError('projects/automation-rule-not-found'),
    }
  await repository.softDeleteRule(existing.id, now())
  return {
    data: {
      object: 'projects.automation-rule',
      id: existing.id,
      deleted: true,
    },
    error: null,
  }
}

export async function listRuns(
  organizationId: string,
  ruleId: string
): Promise<ServiceResult<SerializedAutomationRun[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rule = await repository.retrieveRule(resolved.tenant.id, ruleId)
  if (!rule)
    return {
      data: null,
      error: getError('projects/automation-rule-not-found'),
    }
  const rows = await repository.listRunsForRule(resolved.tenant.id, ruleId)
  return { data: rows.map(serializeAutomationRun), error: null }
}

export type RulePreview = {
  object: 'projects.automation-preview'
  trigger: string
  active: PreviewSelection
  shadow: PreviewSelection
}
type PreviewSelection = {
  selectedRuleId: string | null
  noAction: boolean
  reason: string
  candidates: RuleSelection<DevelopmentRuleInput>['candidates']
}

/**
 * Evaluates a sample event against the saved rules. Read only: it records no
 * run and runs no action, so it is safe to call while designing rules.
 */
export async function previewRuleSelection(
  organizationId: string,
  body: PreviewRuleBody
): Promise<ServiceResult<RulePreview>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rows = await repository.listRules(resolved.tenant.id)
  const rules = rows.map(toDevelopmentRule)
  const facts = {
    trigger: body.trigger,
    projectId: body.projectId ?? null,
    teamId: body.teamId ?? null,
    repositoryId: body.repositoryId ?? null,
    targetBranch: body.targetBranch ?? null,
    sourceBranch: body.sourceBranch ?? null,
    draft: body.draft ?? null,
  }
  const summarize = (mode: 'active' | 'shadow'): PreviewSelection => {
    const selection = selectDevelopmentRule(rules, facts, mode)
    return {
      selectedRuleId: selection.selected?.id ?? null,
      noAction: selection.selected ? isNoAction(selection.selected) : false,
      reason: selection.reason,
      candidates: selection.candidates,
    }
  }
  return {
    data: {
      object: 'projects.automation-preview',
      trigger: body.trigger,
      active: summarize('active'),
      shadow: summarize('shadow'),
    },
    error: null,
  }
}

export type DryRunResult = {
  object: 'projects.automation-test'
  ruleId: string
  subjectType: string
  subjectId: string
  matched: boolean
  scheduledAt?: number | null
  conditions: Array<{ fieldKey: string; op: string; matched: boolean }>
  plannedActions: Array<{ type: string }>
}

export async function testRule(
  organizationId: string,
  ruleId: string,
  body: TestRuleBody & { projectId?: string },
  canReadScheduledSubject?: (projectId: string | null, teamId: string | null) => Promise<boolean>
): Promise<ServiceResult<DryRunResult>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const rule = await repository.retrieveRule(resolved.tenant.id, ruleId)
  if (!rule)
    return {
      data: null,
      error: getError('projects/automation-rule-not-found'),
    }
  const dateOffset = automationDateOffsetSchema.safeParse(rule.dateOffset)
  const scheduled = rule.trigger === DATE_OFFSET_TRIGGER && dateOffset.success
  const subjectType = scheduled
    ? dateOffsetSubject(dateOffset.data.field)
    : triggerSubjectType(rule.trigger as AutomationTrigger)
  const conditions = ruleConditions(rule)
  const snapshot = await buildSubjectSnapshot(
    organizationId,
    subjectType,
    body.subjectId,
    body.projectId,
    needsLayoutScope(conditions)
  )
  if (snapshot.error || !snapshot.snapshot)
    return { data: null, error: snapshot.error }
  const values: LayoutValues = snapshot.snapshot.values
  const changed = cleanChangedProperties(body.changedProperties)
  const propertyEvent = (PROPERTY_EVENT as readonly string[]).includes(rule.trigger)
  if (scheduled && canReadScheduledSubject && !(await canReadScheduledSubject(
    snapshot.snapshot.projectId, typeof values.team === 'string' ? values.team : null
  ))) return { data: null, error: getError('projects/automation-subject-not-found') }
  const perCondition = conditions.map((condition) => ({
    fieldKey: condition.fieldKey,
    op: condition.op,
    matched: condition.fieldKey === 'changedProperty'
      ? propertyEvent && matchChangedProperties([condition], changed)
      : matchesAutomationConditions([condition], values),
  }))
  const dateKey = scheduled ? {
    'issue.dueDate': 'dueDate',
    'issue.plannedStartDate': 'startDate',
    'issue.plannedFinishDate': 'plannedFinishDate',
    'goal.startDate': 'startDate',
    'goal.targetDate': 'dueDate',
    'project.startDate': 'startDate',
    'project.targetDate': 'dueDate',
  }[dateOffset.data.field] : null
  const rawDate = dateKey ? values[dateKey] : null
  const date = typeof rawDate === 'string' && /^\d+$/.test(rawDate) ? Number(rawDate) : null
  const schedule = scheduled ? date === null ? null : computeDateOffsetTime(date, dateOffset.data) : undefined
  const scopeMatches = (!rule.projectId || rule.projectId === snapshot.snapshot.projectId) &&
    (!rule.teamId || values.team === rule.teamId)
  const matched =
    (!propertyEvent || changed.length > 0) &&
    (!scheduled || (schedule !== null && scopeMatches)) &&
    perCondition.every((condition) => condition.matched)
  const actions = Array.isArray(rule.actions)
    ? (rule.actions as Array<{ type?: unknown }>)
    : []
  return {
    data: {
      object: 'projects.automation-test',
      ruleId: rule.id,
      subjectType,
      subjectId: snapshot.snapshot.subjectId,
      matched,
      ...(scheduled ? { scheduledAt: schedule } : {}),
      conditions: perCondition,
      plannedActions: actions.map((action) => ({
        type: typeof action.type === 'string' ? action.type : 'unknown',
      })),
    },
    error: null,
  }
}

export async function createNotificationRecord(
  tenantId: string,
  input: {
    userId: string
    kind: string
    title: string
    subjectType?: string | null
    subjectId?: string | null
    dedupeKey?: string | null
    /** Defaults from `kind`; set it only when the kind alone does not say why. */
    reason?: NotificationReason
    /** Who caused it: a person, an agent Execution id, or an automation rule. */
    actorType?: 'user' | 'agent' | 'automation' | null
    actorId?: string | null
    /** Items with one key show as one Inbox row; defaults to the subject. */
    groupKey?: string | null
    /** Set when the caller already filtered recipients with `filterEnabledRecipients`. */
    preferenceChecked?: boolean
  }
): Promise<NotificationRow | null> {
  if (
    !input.preferenceChecked &&
    !(await isNotificationEnabled(tenantId, input.userId, input.kind))
  )
    return null
  return repository.createNotification({
    id: generateId('notification'),
    tenantId,
    userId: input.userId,
    kind: input.kind,
    title: input.title,
    subjectType: input.subjectType ?? null,
    subjectId: input.subjectId ?? null,
    dedupeKey: input.dedupeKey ?? null,
    reason: input.reason ?? reasonForKind(input.kind),
    actorType: input.actorType ?? null,
    actorId: input.actorId ?? null,
    groupKey:
      input.groupKey ??
      (input.subjectType && input.subjectId
        ? `${input.subjectType}:${input.subjectId}`
        : null),
    createdAt: now(),
  })
}

const DEFAULT_NOTIFICATION_PAGE = 50

/** Decorates one serialized item with the link and rewritten title its subject needs. */
function decorateNotification(
  notification: SerializedNotification,
  row: NotificationRow,
  byId: Map<string, { id: string; projectId: string; title: string | null; body: string }>
): SerializedNotification {
  if (row.subjectType === 'project-updates-feed') {
    return { ...notification, href: '/project-updates?view=system%3Afollowing' }
  }
  if (row.subjectType === 'daily-review') {
    return {
      ...notification,
      href: row.subjectId
        ? `/review/daily?date=${encodeURIComponent(row.subjectId)}`
        : '/review/daily',
    }
  }
  const post = row.subjectId ? byId.get(row.subjectId) : undefined
  return post
    ? {
        ...notification,
        title:
          row.kind === 'mention'
            ? `You were mentioned in a post: ${getPostDisplayTitle(post)}`
            : notification.title
                .replace(/discussions/gi, 'posts')
                .replace(/discussion/gi, 'post'),
        href: `/projects/${encodeURIComponent(post.projectId)}/posts/${encodeURIComponent(post.id)}`,
      }
    : notification
}

/** What scope checks need from an item. */
export type NotificationRowForScope = {
  subjectType?: string | null
  subjectId?: string | null
}

/** Items the caller may not see are dropped before grouping and paging. */
export type NotificationVisibility = (
  rows: readonly NotificationRowForScope[]
) => Promise<ReadonlySet<number>>

/** When an item last surfaced: a snooze that ran out puts it back on top. */
function surfacedAt(row: NotificationRow, at: number): number {
  return snoozeElapsed(row, at)
    ? Number(row.snoozedUntil)
    : Number(row.createdAt)
}

/** Notifications as people read them, with where each one leads. */
export async function presentNotifications(
  tenantId: string,
  rows: NotificationRow[],
  at?: number
): Promise<SerializedNotification[]> {
  const ids = rows
    .filter((row) => row.subjectType === 'discussion' && row.subjectId)
    .map((row) => row.subjectId!)
  const subjects = ids.length
    ? await repository.notificationPostSubjects(tenantId, ids)
    : []
  const byId = new Map(subjects.map((row) => [row.id, row]))
  return rows.map((row) =>
    decorateNotification(serializeNotification(row, at), row, byId)
  )
}

export async function listNotifications(
  organizationId: string,
  userId: string,
  query: {
    state?: NotificationState
    reason?: NotificationReason
    cursor?: string
    limit?: number
  } = {},
  visible?: NotificationVisibility,
  at: number = Number(now())
): Promise<ServiceResult<ListPayload<SerializedNotificationGroup>>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  let rows = await repository.listNotificationsForUser(
    resolved.tenant.id,
    userId,
    { state: query.state ?? 'inbox', ...(query.reason ? { reason: query.reason } : {}) },
    at
  )
  if (visible) {
    const allowed = await visible(rows)
    rows = rows.filter((_, index) => allowed.has(index))
  }
  rows.sort(
    (a, b) =>
      surfacedAt(b, at) - surfacedAt(a, at) || (a.id < b.id ? 1 : -1)
  )
  // One row per group: the newest item represents it.
  const groups = new Map<string, NotificationRow[]>()
  for (const row of rows) {
    const key = row.groupKey ?? row.id
    const members = groups.get(key)
    if (members) members.push(row)
    else groups.set(key, [row])
  }
  const heads = [...groups.values()]
  const start = query.cursor
    ? heads.findIndex((members) => members[0]!.id === query.cursor) + 1
    : 0
  const limit = query.limit ?? DEFAULT_NOTIFICATION_PAGE
  const page = heads.slice(start, start + limit)
  const heading = await presentNotifications(
    resolved.tenant.id,
    page.map((members) => members[0]!),
    at
  )
  return {
    data: {
      items: page.map((members, index) => ({
        ...heading[index]!,
        count: members.length,
        unreadCount: members.filter(
          (member) => member.readAt === null || snoozeElapsed(member, at)
        ).length,
      })),
      hasMore: start + limit < heads.length,
      totalCount: heads.length,
    },
    error: null,
  }
}

export async function notificationCounts(
  organizationId: string,
  userId: string,
  visible?: NotificationVisibility,
  at: number = Number(now())
): Promise<
  ServiceResult<{
    object: 'projects.notification-counts'
    needsAction: number
    unread: number
  }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  let rows = await repository.listNotificationsForUser(
    resolved.tenant.id,
    userId,
    { state: 'inbox' },
    at
  )
  if (visible) {
    const allowed = await visible(rows)
    rows = rows.filter((_, index) => allowed.has(index))
  }
  const unread = rows.filter(
    (row) => row.readAt === null || snoozeElapsed(row, at)
  )
  return {
    data: {
      object: 'projects.notification-counts',
      needsAction: rows.filter((row) =>
        (NEEDS_ACTION_REASONS as readonly string[]).includes(
          row.reason ?? reasonForKind(row.kind)
        )
      ).length,
      unread: unread.length,
    },
    error: null,
  }
}

async function ownedNotification(
  organizationId: string,
  userId: string,
  id: string
): Promise<
  | { row: NotificationRow; error: null }
  | { row: null; error: ReturnType<typeof getError> }
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { row: null, error: resolved.error }
  const row = await repository.retrieveNotification(resolved.tenant.id, id)
  // An Inbox is private: someone else's item is reported as missing.
  if (!row || row.userId !== userId)
    return { row: null, error: getError('projects/notification-not-found') }
  return { row, error: null }
}

export async function setNotificationDone(
  organizationId: string,
  userId: string,
  id: string,
  done: boolean
): Promise<ServiceResult<SerializedNotification>> {
  const found = await ownedNotification(organizationId, userId, id)
  if (found.error) return { data: null, error: found.error }
  const row = await repository.updateNotification(found.row.id, {
    archivedAt: done ? BigInt(found.row.archivedAt ?? now()) : null,
    // Undone puts the item straight back in the Inbox, not back to sleep.
    ...(done ? {} : { snoozedUntil: null }),
  })
  return { data: serializeNotification(row), error: null }
}

export async function snoozeNotification(
  organizationId: string,
  userId: string,
  id: string,
  until: number
): Promise<ServiceResult<SerializedNotification>> {
  const found = await ownedNotification(organizationId, userId, id)
  if (found.error) return { data: null, error: found.error }
  if (until <= Number(now()))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'until',
        description: 'Snooze until a time in the future.',
      }),
    }
  const row = await repository.updateNotification(found.row.id, {
    snoozedUntil: BigInt(until),
    // A snoozed item leaves Done and comes back unread.
    archivedAt: null,
    readAt: null,
  })
  return { data: serializeNotification(row), error: null }
}

export async function markNotificationsDone(
  organizationId: string,
  userId: string,
  filter: { reason?: string; kind?: string; groupKey?: string }
): Promise<ServiceResult<{ object: 'projects.notification-bulk-result'; updated: number }>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const updated = await repository.markInboxNotificationsDone(
    resolved.tenant.id,
    userId,
    filter,
    now()
  )
  return {
    data: { object: 'projects.notification-bulk-result', updated },
    error: null,
  }
}

/**
 * Producers call this when the thing an item asked about is settled (a
 * Decision resolved, a Run moved on, a review request cleared): items whose
 * key starts with `dedupePrefix` leave the Inbox.
 */
export async function completeNotifications(
  tenantId: string,
  dedupePrefix: string,
  kinds?: readonly string[]
): Promise<number> {
  return repository.markNotificationsDoneByDedupePrefix(
    tenantId,
    dedupePrefix,
    now(),
    kinds
  )
}

export async function readNotification(
  organizationId: string,
  id: string,
  userId?: string
): Promise<ServiceResult<SerializedNotification>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await repository.retrieveNotification(resolved.tenant.id, id)
  if (!existing || (userId !== undefined && existing.userId !== userId))
    return { data: null, error: getError('projects/notification-not-found') }
  if (existing.readAt !== null && !snoozeElapsed(existing, Number(now())))
    return { data: serializeNotification(existing), error: null }
  const row = await repository.markNotificationRead(existing.id, now())
  return { data: serializeNotification(row), error: null }
}

function startOfUtcDayUnixSeconds(nowSeconds: number): number {
  return Math.floor(nowSeconds / 86400) * 86400
}

async function sweepDueApproaching(
  tenantId: string,
  organizationId: string,
  nowSeconds: number
): Promise<number> {
  const due = await issues.listDueSoon(
    organizationId,
    nowSeconds,
    nowSeconds + DUE_APPROACHING_WINDOW_SECONDS
  )
  if (due.error || !due.data) return 0
  let produced = 0
  const dayStart = toDbUnixSeconds(startOfUtcDayUnixSeconds(nowSeconds))
  for (const item of due.data) {
    const seen = await repository.existsEventSince(
      tenantId,
      'due-date.approaching',
      'work-item',
      item.id,
      dayStart
    )
    if (seen) continue
    await repository.appendOutboxEvent(repository.directWriter(), {
      id: generateId('automationEvent'),
      tenantId,
      type: 'due-date.approaching',
      subjectType: 'work-item',
      subjectId: item.id,
      payload: toJson({
        organizationId,
        projectId: item.projectId,
        dueDate: item.dueDate,
      }),
      causationDepth: 0,
      createdAt: toDbUnixSeconds(nowSeconds),
    })
    produced += 1
  }
  return produced
}

async function sweepBudgetThreshold(
  tenantId: string,
  organizationId: string,
  nowSeconds: number
): Promise<number> {
  let produced = 0
  const dayStart = toDbUnixSeconds(startOfUtcDayUnixSeconds(nowSeconds))
  let startingAfter: string | undefined
  for (;;) {
    const page = await projects.list(organizationId, {
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    })
    if (page.error || !page.data) return produced
    for (const project of page.data.items) {
      const summary = await finance.getFinancialSummary(
        organizationId,
        project.id,
        { from: 0, to: nowSeconds }
      )
      if (summary.error || !summary.data) continue
      for (const budget of summary.data.budgets) {
        if (!budget.overThreshold) continue
        const seen = await repository.existsEventSince(
          tenantId,
          'budget.threshold-reached',
          'budget',
          budget.budgetId,
          dayStart
        )
        if (seen) continue
        await repository.appendOutboxEvent(repository.directWriter(), {
          id: generateId('automationEvent'),
          tenantId,
          type: 'budget.threshold-reached',
          subjectType: 'budget',
          subjectId: budget.budgetId,
          payload: toJson({
            organizationId,
            projectId: project.id,
            percent: budget.percent,
          }),
          causationDepth: 0,
          createdAt: toDbUnixSeconds(nowSeconds),
        })
        produced += 1
      }
    }
    if (!page.data.hasMore) break
    const items = page.data.items
    startingAfter = items[items.length - 1]?.id
    if (!startingAfter) break
  }
  return produced
}

export type SweepCounts = {
  tenants: number
  dueApproaching: number
  budgetThreshold: number
  dateOffsets: number
}

export async function sweepAutomationEvents(
  nowSeconds: number = nowUnixSeconds()
): Promise<SweepCounts> {
  const identities = await repository.listTenantIdentities()
  const counts: SweepCounts = {
    tenants: identities.length,
    dueApproaching: 0,
    budgetThreshold: 0,
    dateOffsets: 0,
  }
  for (const identity of identities) {
    counts.dueApproaching += await sweepDueApproaching(
      identity.id,
      identity.organizationId,
      nowSeconds
    )
    counts.dateOffsets += await sweepDateOffsets(identity.id, identity.organizationId, nowSeconds)
    counts.budgetThreshold += await sweepBudgetThreshold(
      identity.id,
      identity.organizationId,
      nowSeconds
    )
  }
  return counts
}
