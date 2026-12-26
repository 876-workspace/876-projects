import { generateId } from '../platform/ids.js'
import { unsealWebhookSecret } from '../platform/secure-field.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../platform/timestamps.js'
import * as calendar from '../modules/calendar/index.js'
import * as issues from '../modules/issues/index.js'
import * as labels from '../modules/labels/index.js'
import {
  isRuleAuthorRefusal,
  ruleAuthorRefusal,
} from '../modules/automation/rule-author.js'
import {
  computeRetryDelaySeconds,
  MAX_EVENT_ATTEMPTS,
  recordEventAttempt,
  markEventProcessed,
  claimEvents,
  findRun,
  listRules,
  recordRun,
} from '../modules/automation/automation.repository.js'
import {
  readRuleSecret,
  type AutomationEventRow,
  type AutomationRuleRow,
} from '../modules/automation/automation.serializers.js'
import {
  matchesAutomationConditions,
  needsLayoutScope,
} from '../modules/automation/automation-record-scope.js'
import {
  buttonRuleFingerprint,
  cleanChangedProperties,
  exactButtonModule,
  isInternalPropertyEvent,
  matchChangedProperties,
  PROPERTY_EVENT,
  RECORD_BUTTON_EVENT,
} from '../modules/automation/automation.property-controls.js'
import type { AutomationAction } from '../modules/automation/automation.schemas.js'
import { countCodeMetric } from '../platform/code-metrics.js'
import { isDevelopmentTrigger } from '../modules/automation/automation.development.js'
import { runProviderSideEffects } from './development-provider.js'
import { buildDevelopmentDeps } from './development-automation.deps.js'
import { processDevelopmentEvent } from './development-automation.js'
import {
  buildSubjectSnapshot,
  type SubjectSnapshot,
} from '../modules/automation/automation.subjects.js'
import {
  createNotificationRecord,
  sweepAutomationEvents,
} from '../modules/automation/automation.service.js'
import {
  DATE_OFFSET_TRIGGER,
  dateOffsetPayloadSchema,
  dateOffsetRuleIsCurrent,
  isDateOffsetActionSupported,
} from '../modules/automation/date-offset.js'
import { scheduledAnchorIsCurrent } from '../modules/automation/date-offset.repository.js'
import { sweepAllAgentNotifications } from '../modules/delivery/delivery.agent-notifications.js'
import { postWebhook } from '../modules/automation/webhook.js'
import {
  drainWebhookDeliveries,
  enqueueWebhookDeliveries,
  type DrainWebhooksResult,
} from '../modules/webhooks/index.js'
import { type LayoutCondition } from '@876/projects/layout-rules'

export const AUTOMATION_MAX_DEPTH = 3

export type AutomationActionContext = {
  /** Set for integration-driven rules; Issue changes are attributed to this actor. */
  actor?: { type: 'system'; id: string }
  organizationId: string
  tenantId: string
  ruleId: string
  dedupeKey?: string
  causationDepth: number
  recordRoleKeys?: string[]
  expectedRecordProjectId?: string | null
}

export type ActionResult =
  { ok: true; responseCode?: number } | { ok: false; errorCode: string }

function actorFor(ruleId: string): string {
  return `automation:${ruleId}`
}

function ruleConditions(row: AutomationRuleRow): LayoutCondition[] {
  return Array.isArray(row.conditions)
    ? (row.conditions as LayoutCondition[])
    : []
}

function ruleActions(row: AutomationRuleRow): AutomationAction[] {
  return Array.isArray(row.actions) ? (row.actions as AutomationAction[]) : []
}

function issueMutationContext(ctx: AutomationActionContext) {
  return {
    ...(ctx.actor ? { actor: ctx.actor } : {}),
    automationRuleId: ctx.ruleId,
    causationDepth: ctx.causationDepth,
  }
}

function coerceOptionalNumber(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return value as null | undefined
  if (typeof value === 'number') return value
  if (
    typeof value === 'string' &&
    value.trim() !== '' &&
    Number.isFinite(Number(value))
  )
    return Number(value)
  return undefined
}

async function executeSetField(
  fieldKey: string,
  value: unknown,
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  if (subject.subjectType === 'custom-record') {
    const modules = await import('../modules/custom-modules/index.js')
    if (
      fieldKey !== 'title' &&
      fieldKey !== 'status' &&
      !fieldKey.startsWith('cf:')
    )
      return { ok: false, errorCode: 'automation/unknown-field' }
    const patch: {
      title?: string | null
      statusKey?: string
      fields?: Array<{
        key: string
        value: string | number | boolean | string[] | null
      }>
    } =
      fieldKey === 'title'
        ? typeof value === 'string' || value === null
          ? { title: value }
          : {}
        : fieldKey === 'status'
          ? typeof value === 'string'
            ? { statusKey: value }
            : {}
          : {
              fields: [
                {
                  key: fieldKey.slice('cf:'.length),
                  value: value as string | number | boolean | string[] | null,
                },
              ],
            }
    if (Object.keys(patch).length === 0)
      return { ok: false, errorCode: 'automation/invalid-value' }
    const result = await modules.updateRecordFromAutomation(
      ctx.organizationId,
      subject.subjectId,
      patch,
      {
        automationRuleId: ctx.ruleId,
        causationDepth: ctx.causationDepth,
        roleKeys: ctx.recordRoleKeys,
        expectedProjectId: ctx.expectedRecordProjectId,
      }
    )
    return result.error
      ? { ok: false, errorCode: result.error.code }
      : { ok: true }
  }
  if (subject.subjectType !== 'work-item')
    return { ok: false, errorCode: 'automation/subject-mismatch' }
  const mutation = issueMutationContext(ctx)
  switch (fieldKey) {
    case 'title':
    case 'description':
    case 'priority':
      if (typeof value !== 'string' && value !== null)
        return { ok: false, errorCode: 'automation/invalid-value' }
      break
    case 'state':
    case 'team':
    case 'assignee':
    case 'goal':
    case 'taskList':
      if (typeof value !== 'string' && value !== null)
        return { ok: false, errorCode: 'automation/invalid-value' }
      break
    case 'dueDate':
    case 'startDate':
    case 'estimate': {
      const coerced = coerceOptionalNumber(value)
      if (coerced === undefined)
        return { ok: false, errorCode: 'automation/invalid-value' }
      const patch =
        fieldKey === 'dueDate'
          ? { dueDate: coerced }
          : fieldKey === 'startDate'
            ? { plannedStartDate: coerced }
            : { estimate: coerced }
      const result = await issues.update(
        ctx.organizationId,
        subject.subjectId,
        patch,
        mutation
      )
      return result.error
        ? { ok: false, errorCode: result.error.code }
        : { ok: true }
    }
    case 'labels':
      if (
        !Array.isArray(value) ||
        !value.every((item) => typeof item === 'string')
      )
        return { ok: false, errorCode: 'automation/invalid-value' }
      break
    default:
      if (fieldKey.startsWith('cf:'))
        return { ok: false, errorCode: 'automation/custom-field-unsupported' }
      return { ok: false, errorCode: 'automation/unknown-field' }
  }
  const patch: Record<string, unknown> =
    fieldKey === 'title'
      ? { title: value }
      : fieldKey === 'description'
        ? { description: value }
        : fieldKey === 'state'
          ? { status: value }
          : fieldKey === 'priority'
            ? { priority: value }
            : fieldKey === 'team'
              ? { teamId: value }
              : fieldKey === 'assignee'
                ? { assigneeUserId: value }
                : fieldKey === 'labels'
                  ? { labelIds: value }
                  : fieldKey === 'goal'
                    ? { goalId: value }
                    : { taskListId: value }
  const result = await issues.update(
    ctx.organizationId,
    subject.subjectId,
    patch as Parameters<typeof issues.update>[2],
    mutation
  )
  return result.error
    ? { ok: false, errorCode: result.error.code }
    : { ok: true }
}

async function resolveLabelId(
  organizationId: string,
  labelRef: string
): Promise<string | null> {
  const listed = await labels.list(organizationId)
  if (listed.error || !listed.data) return null
  const found = listed.data.find(
    (label) =>
      label.id === labelRef ||
      label.name.toLowerCase() === labelRef.toLowerCase()
  )
  return found?.id ?? null
}

async function executeToggleLabel(
  mode: 'add' | 'remove',
  labelRef: string,
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  if (subject.subjectType !== 'work-item')
    return { ok: false, errorCode: 'automation/subject-mismatch' }
  const current = await issues.retrieve(ctx.organizationId, subject.subjectId)
  if (current.error || !current.data)
    return {
      ok: false,
      errorCode: current.error?.code ?? 'projects/issue-not-found',
    }
  const currentIds = current.data.labels.map((label) => label.id)
  const labelId = currentIds.includes(labelRef)
    ? labelRef
    : await resolveLabelId(ctx.organizationId, labelRef)
  if (!labelId) return { ok: false, errorCode: 'automation/label-not-found' }
  const next =
    mode === 'add'
      ? [...new Set([...currentIds, labelId])]
      : currentIds.filter((id) => id !== labelId)
  const updated = await issues.update(
    ctx.organizationId,
    subject.subjectId,
    { labelIds: next },
    issueMutationContext(ctx)
  )
  return updated.error
    ? { ok: false, errorCode: updated.error.code }
    : { ok: true }
}

async function executeCreateReminder(
  action: { remindAt?: number | null; offsetMinutesBeforeDue?: number | null },
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  const timing =
    (action.remindAt ?? action.offsetMinutesBeforeDue) != null
      ? {
          ...(action.remindAt !== undefined && action.remindAt !== null
            ? { remindAt: action.remindAt }
            : {}),
          ...(action.offsetMinutesBeforeDue !== undefined &&
          action.offsetMinutesBeforeDue !== null
            ? { offsetMinutesBeforeDue: action.offsetMinutesBeforeDue }
            : {}),
        }
      : subject.values.dueDate
        ? { offsetMinutesBeforeDue: 1440 }
        : null
  if (!timing)
    return { ok: false, errorCode: 'automation/reminder-timing-missing' }
  const target =
    subject.subjectType === 'work-item'
      ? { issueId: subject.subjectId }
      : subject.subjectType === 'goal'
        ? { goalId: subject.subjectId }
        : null
  if (!target) return { ok: false, errorCode: 'automation/subject-mismatch' }
  const created = await calendar.createReminder(ctx.organizationId, {
    ...target,
    ...timing,
    createdBy: actorFor(ctx.ruleId),
  })
  return created.error
    ? { ok: false, errorCode: created.error.code }
    : { ok: true }
}

async function executeCreateEvent(
  action: Extract<AutomationAction, { type: 'create-event' }>,
  rule: AutomationRuleRow,
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  if (!subject.projectId)
    return { ok: false, errorCode: 'automation/project-missing' }
  let startsAt = action.startsAt
  if (startsAt === undefined) {
    if (action.daysFromNow === undefined)
      return { ok: false, errorCode: 'automation/invalid-value' }
    startsAt = nowUnixSeconds() + action.daysFromNow * 86400
  }
  // The event is the author's: on their primary calendar, created by them.
  const authorId = rule.savedByUserId ?? null
  const refusal = await ruleAuthorRefusal({
    organizationId: ctx.organizationId,
    tenantId: ctx.tenantId,
    projectId: subject.projectId,
    userId: authorId,
  })
  if (refusal) return { ok: false, errorCode: refusal }
  const created = await calendar.createEvent(
    ctx.organizationId,
    {
      projectId: subject.projectId,
      ...(subject.subjectType === 'work-item'
        ? { issueId: subject.subjectId }
        : {}),
      ...(subject.subjectType === 'goal' ? { goalId: subject.subjectId } : {}),
      title: action.title,
      description: action.description ?? null,
      startsAt,
      endsAt: action.endsAt ?? null,
    },
    authorId
  )
  return created.error
    ? { ok: false, errorCode: created.error.code }
    : { ok: true }
}

async function executeWebhook(
  url: string,
  rule: AutomationRuleRow,
  event: AutomationEventRow,
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  const sealed = readRuleSecret(rule)
  if (!sealed)
    return { ok: false, errorCode: 'automation/webhook-secret-missing' }
  let secret: string
  try {
    secret = await unsealWebhookSecret(ctx.tenantId, rule.id, sealed)
  } catch {
    return { ok: false, errorCode: 'automation/webhook-secret-unsealable' }
  }
  let delivery: { status: number }
  try {
    delivery = await postWebhook(url, secret, {
      ruleId: rule.id,
      eventId: event.id,
      trigger: event.type,
      subjectType: subject.subjectType,
      subjectId: subject.subjectId,
      projectId: subject.projectId,
      values: subject.values,
    })
  } catch {
    return { ok: false, errorCode: 'automation/webhook-failed' }
  }
  if (delivery.status < 200 || delivery.status >= 300)
    return { ok: false, errorCode: 'automation/webhook-failed' }
  return { ok: true, responseCode: delivery.status }
}

async function executeCreateSubItem(
  action: { title: string; typeKey?: string; assigneeUserId?: string | null },
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  if (subject.subjectType !== 'work-item' || !subject.projectId)
    return { ok: false, errorCode: 'automation/subject-mismatch' }
  const created = await issues.create(
    ctx.organizationId,
    {
      projectId: subject.projectId,
      title: action.title,
      parentIssueId: subject.subjectId,
      ...(action.typeKey ? { typeKey: action.typeKey } : {}),
      ...(action.assigneeUserId !== undefined
        ? { assigneeUserId: action.assigneeUserId }
        : {}),
    },
    issueMutationContext(ctx)
  )
  return created.error
    ? { ok: false, errorCode: created.error.code }
    : { ok: true }
}

export async function executeAutomationAction(
  action: AutomationAction,
  rule: AutomationRuleRow,
  event: AutomationEventRow,
  subject: SubjectSnapshot,
  ctx: AutomationActionContext
): Promise<ActionResult> {
  switch (action.type) {
    case 'set-field':
      return executeSetField(action.fieldKey, action.value, subject, ctx)
    case 'assign': {
      if (subject.subjectType !== 'work-item')
        return { ok: false, errorCode: 'automation/subject-mismatch' }
      const updated = await issues.update(
        ctx.organizationId,
        subject.subjectId,
        { assigneeUserId: action.userId },
        issueMutationContext(ctx)
      )
      return updated.error
        ? { ok: false, errorCode: updated.error.code }
        : { ok: true }
    }
    case 'add-label':
      return executeToggleLabel('add', action.label, subject, ctx)
    case 'remove-label':
      return executeToggleLabel('remove', action.label, subject, ctx)
    case 'create-reminder':
      return executeCreateReminder(action, subject, ctx)
    case 'create-event':
      return executeCreateEvent(action, rule, subject, ctx)
    case 'notify': {
      await createNotificationRecord(ctx.tenantId, {
        userId: action.userId,
        kind: action.kind ?? 'automation',
        title: action.title,
        ...(ctx.dedupeKey
          ? { dedupeKey: `${ctx.dedupeKey}:${action.userId}` }
          : {}),
        subjectType: subject.subjectType,
        subjectId: subject.subjectId,
      })
      return { ok: true }
    }
    case 'call-webhook':
      return executeWebhook(action.url, rule, event, subject, ctx)
    case 'create-sub-item':
      return executeCreateSubItem(action, subject, ctx)
    case 'no-action':
      return { ok: true }
    case 'assign-github-actor':
      // Resolved to a plain assign by the development evaluator before it runs.
      return { ok: false, errorCode: 'automation/unresolved-actor' }
  }
}

function readPayloadOrganizationId(event: AutomationEventRow): string | null {
  if (typeof event.payload !== 'object' || event.payload === null) return null
  const value = (event.payload as Record<string, unknown>).organizationId
  return typeof value === 'string' && value.length > 0 ? value : null
}

function readPayloadProjectId(event: AutomationEventRow): string | undefined {
  if (typeof event.payload !== 'object' || event.payload === null)
    return undefined
  const value = (event.payload as Record<string, unknown>).projectId
  return typeof value === 'string' ? value : undefined
}

async function writeRun(params: {
  tenantId: string
  ruleId: string
  eventId: string
  status: 'succeeded' | 'failed' | 'skipped'
  errorCode: string | null
  attempt: number
  responseCode?: number | null
  startedAtMs: number
}): Promise<void> {
  const finishedAtMs = Date.now()
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  await recordRun({
    id: generateId('automationRun'),
    tenantId: params.tenantId,
    ruleId: params.ruleId,
    eventId: params.eventId,
    status: params.status,
    errorCode: params.errorCode,
    attempt: params.attempt,
    responseCode: params.responseCode ?? null,
    startedAt: toDbUnixSeconds(Math.floor(params.startedAtMs / 1000)),
    finishedAt: toDbUnixSeconds(Math.floor(finishedAtMs / 1000)),
    durationMs: Math.max(0, finishedAtMs - params.startedAtMs),
    createdAt: timestamp,
  })
}

export type ProcessedEventCounts = {
  succeeded: number
  failed: number
  skipped: number
}

export async function processAutomationEvent(
  event: AutomationEventRow
): Promise<ProcessedEventCounts> {
  const counts: ProcessedEventCounts = { succeeded: 0, failed: 0, skipped: 0 }
  const attempt = event.attempts + 1
  if (isDevelopmentTrigger(event.type)) {
    const developmentRules = (await listRules(event.tenantId)).filter(
      (rule) => rule.trigger === event.type
    )
    const result = await processDevelopmentEvent(
      event,
      developmentRules,
      buildDevelopmentDeps(executeAutomationAction, event)
    )
    const provider = await runProviderSideEffects(event)
    counts.succeeded += result.succeeded
    counts.failed += result.failed + (provider.failed ? 1 : 0)
    counts.skipped += result.skipped + result.shadow
    for (const [metric, count] of [
      ['automation.applied', result.succeeded],
      ['automation.skipped', result.skipped + result.shadow],
      ['automation.failed', result.failed],
    ] as const)
      if (count > 0)
        countCodeMetric(metric, {
          tenantId: event.tenantId,
          count,
          event: event.type,
        })
    const finishedAt = toDbUnixSeconds(nowUnixSeconds())
    if (counts.failed > 0 && attempt < MAX_EVENT_ATTEMPTS)
      await recordEventAttempt(
        event.id,
        attempt,
        finishedAt + BigInt(computeRetryDelaySeconds(attempt))
      )
    else await markEventProcessed(event.id, finishedAt)
    return counts
  }
  let providerFailed = false
  if (
    event.type === 'work-item.state-changed' ||
    event.type === 'work-item.updated'
  )
    providerFailed = (await runProviderSideEffects(event)).failed
  if (providerFailed) counts.failed += 1
  // A failed GitHub outbound sync must retry like a failed rule, not be
  // marked processed. Rules that already succeeded are skipped on retry.
  const settleEarly = () =>
    providerFailed && attempt < MAX_EVENT_ATTEMPTS
      ? recordEventAttempt(
          event.id,
          attempt,
          toDbUnixSeconds(nowUnixSeconds()) +
            BigInt(computeRetryDelaySeconds(attempt))
        )
      : markEventProcessed(event.id, toDbUnixSeconds(nowUnixSeconds()))
  const payload =
    typeof event.payload === 'object' && event.payload !== null
      ? (event.payload as Record<string, unknown>)
      : {}
  const button = event.type === RECORD_BUTTON_EVENT
  const property = (PROPERTY_EVENT as readonly string[]).includes(event.type)
  const changedProperties = property
    ? cleanChangedProperties(payload.changedProperties)
    : []
  const scheduledType = event.type === DATE_OFFSET_TRIGGER
  const parsedSchedule = scheduledType
    ? dateOffsetPayloadSchema.safeParse(event.payload)
    : null
  if (scheduledType && !parsedSchedule?.success) {
    await settleEarly()
    return counts
  }
  const schedule = parsedSchedule?.success ? parsedSchedule.data : null
  const rules = (await listRules(event.tenantId)).filter(
    (rule) =>
      rule.enabled &&
      rule.trigger === event.type &&
      (!schedule ||
        dateOffsetRuleIsCurrent(
          rule,
          schedule,
          event.subjectType,
          nowUnixSeconds()
        )) &&
      (!button ||
        (event.subjectType === 'custom-record' &&
          rule.id === payload.ruleId &&
          buttonRuleFingerprint(rule) === payload.buttonFingerprint &&
          ruleActions(rule).length > 0 &&
          ruleActions(rule).every((action) => action.type === 'set-field')))
  )
  if (rules.length === 0) {
    await settleEarly()
    return counts
  }

  if (event.causationDepth > AUTOMATION_MAX_DEPTH) {
    for (const rule of rules)
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'skipped',
        errorCode: 'automation/max-depth-exceeded',
        attempt,
        startedAtMs: Date.now(),
      })
    counts.skipped += rules.length
    await settleEarly()
    return counts
  }

  const organizationId = readPayloadOrganizationId(event)
  if (!organizationId) {
    for (const rule of rules)
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'failed',
        errorCode: 'automation/organization-missing',
        attempt,
        startedAtMs: Date.now(),
      })
    counts.failed += rules.length
    await settleEarly()
    return counts
  }

  if (
    schedule &&
    !(await scheduledAnchorIsCurrent(event.tenantId, event.subjectId, schedule))
  ) {
    await settleEarly()
    return counts
  }

  const snapshot = await buildSubjectSnapshot(
    organizationId,
    event.subjectType as SubjectSnapshot['subjectType'],
    event.subjectId,
    readPayloadProjectId(event),
    rules.some((rule) => needsLayoutScope(ruleConditions(rule)))
  )
  if (snapshot.error || !snapshot.snapshot) {
    const code =
      snapshot.error && snapshot.error.code === 'projects/invalid-request'
        ? snapshot.error.code
        : 'projects/automation-subject-not-found'
    for (const rule of rules)
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'failed',
        errorCode: code,
        attempt,
        startedAtMs: Date.now(),
      })
    counts.failed += rules.length
    await settleEarly()
    return counts
  }
  const subject = snapshot.snapshot

  let eventFailed = false
  for (const rule of rules) {
    if (rule.projectId !== null && rule.projectId !== subject.projectId)
      continue
    const existing = await findRun(rule.id, event.id)
    // A refused author changes only when someone saves the rule, and the rule's
    // other actions already ran, so a retry of the event must not repeat them.
    if (
      existing?.status === 'succeeded' ||
      (existing?.status === 'failed' && isRuleAuthorRefusal(existing.errorCode))
    ) {
      counts.skipped += 1
      continue
    }
    const conditions = ruleConditions(rule)
    const buttonScope = button ? exactButtonModule(conditions) : null
    if (
      (button &&
        (!buttonScope ||
          buttonScope !== subject.values.module ||
          payload.projectId !== subject.projectId)) ||
      (property && !matchChangedProperties(conditions, changedProperties)) ||
      !matchesAutomationConditions(
        property
          ? conditions.filter(
              (condition) => condition.fieldKey !== 'changedProperty'
            )
          : conditions,
        subject.values
      )
    ) {
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'skipped',
        errorCode: null,
        attempt,
        startedAtMs: Date.now(),
      })
      counts.skipped += 1
      continue
    }
    if (schedule && rule.mode === 'shadow') {
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'skipped',
        errorCode: 'automation/shadow-only',
        attempt,
        startedAtMs: Date.now(),
      })
      counts.skipped += 1
      continue
    }
    const startedAtMs = Date.now()
    const ctx: AutomationActionContext = {
      organizationId,
      tenantId: event.tenantId,
      ruleId: rule.id,
      causationDepth: event.causationDepth + 1,
      ...(button ? { expectedRecordProjectId: subject.projectId } : {}),
      ...(button && Array.isArray(payload.roleKeys)
        ? {
            recordRoleKeys: payload.roleKeys
              .filter((value): value is string => typeof value === 'string')
              .slice(0, 100),
          }
        : {}),
    }
    let failure: string | null = null
    let refusal: string | null = null
    let responseCode: number | null = null
    try {
      for (const [index, action] of ruleActions(rule).entries()) {
        if (
          schedule &&
          !isDateOffsetActionSupported(action.type, schedule.dateOffset.field)
        ) {
          failure = 'automation/unsupported-action'
          break
        }
        const actionResult = await executeAutomationAction(
          action,
          rule,
          event,
          subject,
          schedule
            ? { ...ctx, dedupeKey: `${event.id}:${rule.id}:${index}` }
            : ctx
        )
        if (!actionResult.ok) {
          // The rule's other actions need no author, so they still run.
          if (isRuleAuthorRefusal(actionResult.errorCode)) {
            refusal = actionResult.errorCode
            continue
          }
          failure = actionResult.errorCode
          break
        }
        if (actionResult.responseCode !== undefined)
          responseCode = actionResult.responseCode
      }
    } catch {
      failure = 'automation/action-failed'
    }
    if (failure || refusal) {
      // Retrying cures a failure, never a refusal.
      if (failure) eventFailed = true
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'failed',
        errorCode: failure ?? refusal,
        attempt,
        startedAtMs,
      })
      counts.failed += 1
    } else {
      await writeRun({
        tenantId: event.tenantId,
        ruleId: rule.id,
        eventId: event.id,
        status: 'succeeded',
        errorCode: null,
        attempt,
        responseCode,
        startedAtMs,
      })
      counts.succeeded += 1
    }
  }

  const finishedAt = toDbUnixSeconds(nowUnixSeconds())
  if (eventFailed || providerFailed) {
    const attempts = event.attempts + 1
    if (attempts >= MAX_EVENT_ATTEMPTS) {
      await markEventProcessed(event.id, finishedAt)
    } else {
      await recordEventAttempt(
        event.id,
        attempts,
        finishedAt + BigInt(computeRetryDelaySeconds(attempts))
      )
    }
  } else {
    await markEventProcessed(event.id, finishedAt)
  }
  return counts
}

export type DrainResult = ProcessedEventCounts & {
  claimed: number
  processedEvents: number
  swept: {
    tenants: number
    dueApproaching: number
    budgetThreshold: number
    dateOffsets: number
  }
  webhooks: DrainWebhooksResult
}

export async function drainAutomation(
  limit = 50,
  nowSeconds: number = nowUnixSeconds()
): Promise<DrainResult> {
  const swept = await sweepAutomationEvents(nowSeconds)
  // Presence expiring writes nothing, so the stale agent notices come from here.
  await sweepAllAgentNotifications(nowSeconds)
  const claimed = await claimEvents(limit, toDbUnixSeconds(nowSeconds))
  const totals: DrainResult = {
    claimed: claimed.length,
    processedEvents: 0,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    swept,
    webhooks: {
      claimed: 0,
      delivered: 0,
      scheduled: 0,
      failed: 0,
      disabled: 0,
    },
  }
  for (const event of claimed) {
    // These workflow-only events may carry role context or private property keys.
    if (
      !isInternalPropertyEvent(event.type) &&
      event.type !== DATE_OFFSET_TRIGGER
    )
      await enqueueWebhookDeliveries({
        id: event.id,
        tenantId: event.tenantId,
        type: event.type,
        subjectType: event.subjectType,
        subjectId: event.subjectId,
        payload: event.payload ?? {},
        createdAt: Number(event.createdAt),
      })
    const counts = await processAutomationEvent({
      ...event,
      causationDepth: Number(event.causationDepth),
      attempts: Number(event.attempts),
    })
    totals.processedEvents += 1
    totals.succeeded += counts.succeeded
    totals.failed += counts.failed
    totals.skipped += counts.skipped
  }
  totals.webhooks = await drainWebhookDeliveries()
  return totals
}
