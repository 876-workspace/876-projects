import type { ActivityFilter } from '@876/projects/activity-kinds'
import {
  NO_NAME_ACCESS,
  withRecordNames,
  type NameAccess,
} from '../../platform/activity-names.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type { GoalSummary } from '@876/projects/contracts'
import {
  buildCustomFieldValueData,
  customFieldOptionKeys,
  missingRequiredFieldKey,
} from '../custom-fields/field-values.js'
import * as tenants from '../tenants/index.js'
import * as details from './goal-details.repository.js'
import {
  serializeGoalComment,
  serializeGoalCustomField,
  serializeGoalCustomFieldValue,
  serializeGoalEvent,
  type GoalCommentRow,
  type GoalCustomFieldRow,
  type GoalCustomFieldValueRow,
  type GoalEventRow,
} from './goal-details.serializers.js'
import type {
  CloneGoalBody,
  CreateGoalCustomFieldBody,
  CreateGoalWithActorBody,
  SetGoalCustomFieldsBody,
  UpdateGoalCustomFieldBody,
  UpdateGoalWithActorBody,
} from './goal-details.schemas.js'
import * as automation from '../automation/index.js'
import * as collaboration from '../collaboration/index.js'
import * as layouts from '../layouts/index.js'
import * as core from './work-structure.service.js'
import * as structureRepository from './work-structure.repository.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

class GoalMutationError extends Error {
  constructor(readonly projectsError: ProjectsError) {
    super(projectsError.message)
  }
}

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { tenant, error: null }
    : { tenant: null, error: getError('projects/tenant-not-found') }
}

async function resolveGoal(organizationId: string, id: string) {
  const result = await core.retrieveGoal(organizationId, id)
  return result.error || !result.data
    ? {
        goal: null,
        error: result.error ?? getError('projects/goal-not-found'),
      }
    : { goal: result.data, error: null }
}

async function addEvent(
  tenantId: string,
  goalId: string,
  actorUserId: string | null | undefined,
  type: string,
  fromValue: string | null = null,
  toValue: string | null = null
) {
  return details.createGoalEvent({
    id: generateId('goalEvent'),
    tenantId,
    goalId,
    actorUserId: actorUserId ?? null,
    type,
    fromValue,
    toValue,
    createdAt: now(),
  })
}

function goalLayoutIncoming(
  body: CreateGoalWithActorBody | UpdateGoalWithActorBody
): layouts.LayoutFieldInput {
  const incoming: layouts.LayoutFieldInput = {}
  if (body.name !== undefined) incoming.title = body.name
  if (body.description !== undefined) incoming.description = body.description
  if (body.status !== undefined) incoming.state = body.status
  if (body.ownerUserId !== undefined) incoming.assignee = body.ownerUserId
  if (body.startDate !== undefined) incoming.startDate = body.startDate
  if (body.targetDate !== undefined) incoming.dueDate = body.targetDate
  return incoming
}

export async function createGoal(
  organizationId: string,
  body: CreateGoalWithActorBody
) {
  const { actorUserId, ...input } = body
  const layoutCheck = await layouts.enforceLayoutRules({
    organizationId,
    entity: 'goal',
    existing: {},
    incoming: goalLayoutIncoming(body),
  })
  if (layoutCheck.error) return { data: null, error: layoutCheck.error }
  const created = await core.createGoal(organizationId, input)
  if (created.error || !created.data) return created

  const goal = created.data

  await addEvent(
    goal.tenantId,
    goal.id,
    actorUserId,
    'created',
    null,
    goal.key
  )

  const createdMentioned = goal.description
    ? collaboration.mentionedUserIds(goal.description, actorUserId ?? null)
    : []
  await collaboration.ensureFollowsForTenant(goal.tenantId, [
    ...(actorUserId
      ? [
          {
            subjectType: 'goal',
            subjectId: goal.id,
            userId: actorUserId,
          },
        ]
      : []),
    ...(goal.ownerUserId
      ? [
          {
            subjectType: 'goal',
            subjectId: goal.id,
            userId: goal.ownerUserId,
          },
        ]
      : []),
    ...createdMentioned.map((userId) => ({
      subjectType: 'goal' as const,
      subjectId: goal.id,
      userId,
    })),
  ])
  await collaboration.notifyMentionedUsers({
    tenantId: goal.tenantId,
    userIds: createdMentioned,
    subjectType: 'goal',
    subjectId: goal.id,
    title: `You were mentioned in ${goal.name}`,
  })
  return { data: goal, error: null }
}

export async function updateGoal(
  organizationId: string,
  id: string,
  body: UpdateGoalWithActorBody
) {
  const before = await resolveGoal(organizationId, id)
  if (before.error || !before.goal)
    return {
      data: null,
      error: before.error ?? getError('projects/goal-not-found'),
    }

  const { actorUserId, dryRun, ...input } = body
  const storedValues = await listCustomFieldValues(organizationId, id)
  if (storedValues.error) return { data: null, error: storedValues.error }
  const storedCustomFields: layouts.LayoutFieldInput = {}
  for (const value of storedValues.data)
    storedCustomFields[`cf:${value.fieldKey}`] = value.value
  const layoutCheck = await layouts.enforceLayoutRules({
    organizationId,
    entity: 'goal',
    existing: {
      title: before.goal.name,
      description: before.goal.description,
      state: before.goal.status,
      assignee: before.goal.ownerUserId,
      startDate: before.goal.startDate,
      dueDate: before.goal.targetDate,
      ...storedCustomFields,
    },
    incoming: goalLayoutIncoming(body),
  })
  if (layoutCheck.error) return { data: null, error: layoutCheck.error }
  if (dryRun) return core.updateGoal(organizationId, id, input, { dryRun: true })
  let updated: Awaited<ReturnType<typeof core.updateGoal>>
  try {
    updated = await structureRepository.transaction(async (tx) => {
      const result = await core.updateGoal(organizationId, id, input, {
        client: tx.client,
      })
      if (result.error || !result.data)
        throw new GoalMutationError(
          result.error ?? getError('projects/goal-not-found')
        )
      if (
        before.goal.status !== 'completed' &&
        result.data.status === 'completed'
      ) {
        await automation.appendOutboxEvent(tx.client, {
          tenantId: result.data.tenantId,
          type: 'goal.completed',
          subjectType: 'goal',
          subjectId: result.data.id,
          payload: {
            organizationId,
            projectId: result.data.projectId,
            goalId: result.data.id,
          },
          causationDepth: 0,
        })
      }
      return result
    })
  } catch (error) {
    if (error instanceof GoalMutationError)
      return { data: null, error: error.projectsError }
    throw error
  }
  if (updated.error || !updated.data) return updated

  const statusChanged = before.goal.status !== updated.data.status
  await addEvent(
    updated.data.tenantId,
    updated.data.id,
    actorUserId,
    statusChanged ? 'status-changed' : 'updated',
    statusChanged ? before.goal.status : null,
    statusChanged ? updated.data.status : null
  )

  const ownerChanged =
    input.ownerUserId !== undefined &&
    input.ownerUserId !== before.goal.ownerUserId
  const updatedMentioned =
    input.description !== undefined && input.description !== null
      ? collaboration.mentionedUserIds(input.description, actorUserId ?? null)
      : []
  await collaboration.ensureFollowsForTenant(updated.data.tenantId, [
    ...(ownerChanged && input.ownerUserId
      ? [
          {
            subjectType: 'goal',
            subjectId: updated.data.id,
            userId: input.ownerUserId,
          },
        ]
      : []),
    ...updatedMentioned.map((userId) => ({
      subjectType: 'goal' as const,
      subjectId: updated.data.id,
      userId,
    })),
  ])
  await collaboration.notifyMentionedUsers({
    tenantId: updated.data.tenantId,
    userIds: updatedMentioned,
    subjectType: 'goal',
    subjectId: updated.data.id,
    title: `You were mentioned in ${updated.data.name}`,
  })
  return updated
}

function issueProgress(issueCount: number, completedIssueCount: number) {
  return {
    issueCount,
    completedIssueCount,
    progressPercent:
      issueCount === 0 ? 0 : Math.round((completedIssueCount / issueCount) * 100),
  }
}

export async function goalSummary(
  organizationId: string,
  id: string
): Promise<ServiceResult<GoalSummary>> {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }

  const goal = resolved.goal
  const counts = await details.goalProgress(
    goal.tenantId,
    goal.projectId,
    goal.id
  )
  const childGoals: GoalSummary['childGoals'] = []
  let total = 0
  let completed = 0
  for (const { id, key, name, status, issueCount, completedIssueCount } of counts) {
    total += issueCount
    completed += completedIssueCount
    if (id !== goal.id) {
      childGoals.push({
        id,
        key,
        name,
        status,
        progress: issueProgress(issueCount, completedIssueCount),
      })
    }
  }
  return {
    data: {
      object: 'projects.goal-summary',
      goalId: goal.id,
      parentGoalId: goal.parentGoalId,
      childGoals,
      ...issueProgress(total, completed),
    },
    error: null,
  }
}

export async function listComments(organizationId: string, id: string) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  return {
    data: (
      await details.listGoalComments(resolved.goal.tenantId, id)
    ).map((row) => serializeGoalComment(row as GoalCommentRow)),
    error: null,
  }
}

export async function createComment(
  organizationId: string,
  id: string,
  body: { body: string; authorUserId: string }
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const timestamp = now()
  const row = await details.createGoalComment({
    id: generateId('comment'),
    tenantId: resolved.goal.tenantId,
    goalId: id,
    authorUserId: body.authorUserId,
    body: body.body,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  await addEvent(
    resolved.goal.tenantId,
    id,
    body.authorUserId,
    'comment-added'
  )
  const commentMentioned = collaboration.mentionedUserIds(
    body.body,
    body.authorUserId
  )
  await collaboration.ensureFollowsForTenant(resolved.goal.tenantId, [
    { subjectType: 'goal', subjectId: id, userId: body.authorUserId },
    ...commentMentioned.map((userId) => ({
      subjectType: 'goal' as const,
      subjectId: id,
      userId,
    })),
  ])
  await collaboration.notifyMentionedUsers({
    tenantId: resolved.goal.tenantId,
    userIds: commentMentioned,
    subjectType: 'goal',
    subjectId: id,
    title: `You were mentioned in ${resolved.goal.name}`,
  })
  return {
    data: serializeGoalComment(row as GoalCommentRow),
    error: null,
  }
}

export async function updateComment(
  organizationId: string,
  id: string,
  commentId: string,
  body: { body: string; actorUserId: string }
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const existing = await details.retrieveGoalComment(
    resolved.goal.tenantId,
    id,
    commentId
  )
  if (!existing)
    return { data: null, error: getError('projects/comment-not-found') }
  if (existing.authorUserId !== body.actorUserId)
    return { data: null, error: getError('projects/comment-not-owned') }
  const row = await details.updateGoalComment(commentId, body.body, now())
  await addEvent(
    resolved.goal.tenantId,
    id,
    body.actorUserId,
    'comment-updated'
  )
  return {
    data: serializeGoalComment(row as GoalCommentRow),
    error: null,
  }
}

export async function deleteComment(
  organizationId: string,
  id: string,
  commentId: string,
  actorUserId: string
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const existing = await details.retrieveGoalComment(
    resolved.goal.tenantId,
    id,
    commentId
  )
  if (!existing)
    return { data: null, error: getError('projects/comment-not-found') }
  if (existing.authorUserId !== actorUserId)
    return { data: null, error: getError('projects/comment-not-owned') }
  await details.deleteGoalComment(commentId, now())
  await addEvent(
    resolved.goal.tenantId,
    id,
    actorUserId,
    'comment-deleted'
  )
  return {
    data: {
      object: 'projects.goal-comment' as const,
      id: commentId,
      deleted: true as const,
    },
    error: null,
  }
}

export async function listEvents(
  organizationId: string,
  id: string,
  query: {
    kind?: ActivityFilter
    actor?: string
    limit?: number
    starting_after?: string
  } = {},
  names: NameAccess = NO_NAME_ACCESS
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const rows = await details.listGoalEvents(resolved.goal.tenantId, id, {
    kind: query.kind,
    actor: query.actor,
    limit: query.limit,
    startingAfter: query.starting_after,
  })
  const events = (query.limit ? rows.slice(0, query.limit) : rows).map((row) =>
    serializeGoalEvent(row as GoalEventRow)
  )
  return {
    data: {
      items: await withRecordNames(
        resolved.goal.tenantId,
        events,
        { from: 'fromValue', to: 'toValue' },
        names
      ),
      hasMore: Boolean(query.limit) && rows.length > query.limit!,
    },
    error: null,
  }
}

export async function listCustomFields(organizationId: string) {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  return {
    data: (await details.listGoalCustomFields(resolved.tenant.id)).map(
      (row) => serializeGoalCustomField(row as GoalCustomFieldRow)
    ),
    error: null,
  }
}

export async function createCustomField(
  organizationId: string,
  body: CreateGoalCustomFieldBody
) {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  if (
    await details.retrieveGoalCustomFieldByKey(
      resolved.tenant.id,
      body.key
    )
  )
    return { data: null, error: getError('projects/custom-field-key-taken') }
  const timestamp = now()
  const row = await details.createGoalCustomField({
    id: generateId('customField'),
    tenantId: resolved.tenant.id,
    key: body.key,
    label: body.label,
    fieldType: body.fieldType,
    options: body.options ?? undefined,
    required: body.required ?? false,
    description: body.description ?? null,
    position: body.position ?? 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return {
    data: serializeGoalCustomField(row as GoalCustomFieldRow),
    error: null,
  }
}

export async function updateCustomField(
  organizationId: string,
  fieldId: string,
  body: UpdateGoalCustomFieldBody
) {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await details.retrieveGoalCustomField(
    resolved.tenant.id,
    fieldId
  )
  if (!existing)
    return { data: null, error: getError('projects/custom-field-not-found') }
  const nextType = body.fieldType ?? existing.fieldType
  const nextOptions = body.options ?? existing.options
  const isOptionType = nextType === 'select' || nextType === 'multi-select'
  if (isOptionType && customFieldOptionKeys(nextOptions).length === 0)
    return { data: null, error: getError('projects/invalid-request') }
  if (!isOptionType && body.options !== undefined)
    return { data: null, error: getError('projects/invalid-request') }
  const row = await details.updateGoalCustomField(fieldId, {
    ...body,
    updatedAt: now(),
  })
  return {
    data: serializeGoalCustomField(row as GoalCustomFieldRow),
    error: null,
  }
}

export async function deleteCustomField(
  organizationId: string,
  fieldId: string
) {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const existing = await details.retrieveGoalCustomField(
    resolved.tenant.id,
    fieldId
  )
  if (!existing)
    return { data: null, error: getError('projects/custom-field-not-found') }
  await details.archiveGoalCustomField(fieldId, now())
  return {
    data: {
      object: 'projects.goal-custom-field' as const,
      id: fieldId,
      deleted: true as const,
    },
    error: null,
  }
}

export async function listCustomFieldValues(
  organizationId: string,
  id: string
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  return {
    data: (
      await details.listGoalCustomFieldValues(
        resolved.goal.tenantId,
        id
      )
    ).map((row) =>
      serializeGoalCustomFieldValue(row as GoalCustomFieldValueRow)
    ),
    error: null,
  }
}

export async function setCustomFieldValues(
  organizationId: string,
  id: string,
  body: SetGoalCustomFieldsBody
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const fields = await details.listGoalCustomFields(
    resolved.goal.tenantId
  )
  const byId = new Map(fields.map((field) => [field.id, field]))
  const seen = new Set<string>()
  for (const input of body.customFields) {
    if (seen.has(input.fieldId))
      return { data: null, error: getError('projects/invalid-request') }
    seen.add(input.fieldId)
    const field = byId.get(input.fieldId)
    if (!field)
      return { data: null, error: getError('projects/custom-field-not-found') }
    const parsed = buildCustomFieldValueData(field, input.value)
    if (parsed.error) return parsed
  }
  const missingKey = missingRequiredFieldKey(
    fields,
    body.customFields,
    new Set<string>()
  )
  if (missingKey)
    return {
      data: null,
      error: getError('projects/required-custom-field-missing', {
        param: missingKey,
      }),
    }

  const timestamp = now()
  for (const input of body.customFields) {
    const field = byId.get(input.fieldId)
    if (!field) continue
    const parsed = buildCustomFieldValueData(field, input.value)
    if (parsed.error) return parsed
    if (!parsed.data) {
      await details.clearGoalCustomFieldValue(
        resolved.goal.tenantId,
        id,
        field.id
      )
      continue
    }
    await details.upsertGoalCustomFieldValue({
      id: generateId('customFieldValue'),
      tenantId: resolved.goal.tenantId,
      goalId: id,
      fieldId: field.id,
      ...parsed.data,
      updatedBy: body.updatedBy ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
  }
  await addEvent(
    resolved.goal.tenantId,
    id,
    body.updatedBy,
    'custom-fields-updated'
  )
  return listCustomFieldValues(organizationId, id)
}

export async function cloneGoal(
  organizationId: string,
  id: string,
  body: CloneGoalBody
) {
  const source = await resolveGoal(organizationId, id)
  if (source.error || !source.goal)
    return {
      data: null,
      error: source.error ?? getError('projects/goal-not-found'),
    }
  const created = await createGoal(organizationId, {
    projectId: source.goal.projectId,
    key: body.key,
    name: body.name,
    summary: source.goal.summary,
    description: source.goal.description,
    status: 'open',
    ownerUserId: source.goal.ownerUserId,
    startDate: source.goal.startDate,
    targetDate: source.goal.targetDate,
    position: source.goal.position,
    actorUserId: body.actorUserId,
  })
  if (created.error || !created.data) return created

  const values = await listCustomFieldValues(
    organizationId,
    source.goal.id
  )
  if (values.error) return { data: null, error: values.error }
  if (values.data.length > 0) {
    const copied = await setCustomFieldValues(organizationId, created.data.id, {
      customFields: values.data.map((value) => ({
        fieldId: value.fieldId,
        value: value.value,
      })),
      updatedBy: body.actorUserId,
    })
    if (copied.error) return { data: null, error: copied.error }
  }
  return created
}

export async function listVisibleGoalComments(
  organizationId: string,
  id: string
) {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const rows = await details.listGoalComments(
    resolved.goal.tenantId,
    id
  )
  return {
    data: (rows as GoalCommentRow[]).filter((row) => row.clientVisible),
    error: null,
  }
}

export async function setGoalCommentVisibility(
  organizationId: string,
  id: string,
  commentId: string,
  clientVisible: boolean
): Promise<
  ServiceResult<{ object: string; id: string; clientVisible: boolean }>
> {
  const resolved = await resolveGoal(organizationId, id)
  if (resolved.error || !resolved.goal)
    return {
      data: null,
      error: resolved.error ?? getError('projects/goal-not-found'),
    }
  const existing = await details.retrieveGoalComment(
    resolved.goal.tenantId,
    id,
    commentId
  )
  if (!existing)
    return { data: null, error: getError('projects/comment-not-found') }
  const updated = await details.setGoalCommentVisibility(
    existing.id,
    clientVisible,
    now()
  )
  return {
    data: {
      object: 'projects.goal-comment',
      id: (updated as GoalCommentRow).id,
      clientVisible: (updated as GoalCommentRow).clientVisible,
    },
    error: null,
  }
}
