import { isDeepStrictEqual } from 'node:util'

import type {
  SoftwareExample,
  SoftwareExampleInput,
  SoftwareExamplePatch,
  LifecycleDefinition,
  LifecycleDefinitionInput,
  SoftwareSetting,
  SoftwareSettingInput,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  DEFAULT_PAGE,
  MAX_PAGE,
  isPerson,
  isUniqueViolation,
  pageOf,
  recordKnowledgeEvent,
  requirePerson,
  resolveEntity,
  resolveProjectScope,
  type KnowledgeActor,
} from './knowledge.actor.js'

// -- Examples ---------------------------------------------------------------

type ExampleRow = Prisma.SoftwareExampleGetPayload<object>

export function serializeExample(row: ExampleRow): SoftwareExample {
  return {
    object: 'projects.software-example',
    id: row.id,
    projectId: row.projectId,
    entityId: row.entityId,
    statementId: row.statementId,
    title: row.title,
    given: row.given,
    when: row.when,
    then: row.then,
    input: row.inputJson ?? null,
    expected: row.expectedJson ?? null,
    confirmedByUserId: row.confirmedByUserId,
    confirmedAt: row.confirmedAt === null ? null : Number(row.confirmedAt),
    revision: row.revision,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

const json = (value: unknown) =>
  value === null || value === undefined
    ? undefined
    : (value as Prisma.InputJsonValue)

export async function createExample(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: SoftwareExampleInput
): Promise<ServiceResult<SoftwareExample>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = await resolveEntity(prisma, scope, input.entity)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  if (input.statement) {
    const statement = await prisma.softwareStatement.findFirst({
      where: {
        id: input.statement,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        entityId: entity.id,
      },
      select: { id: true },
    })
    if (!statement)
      return {
        data: null,
        error: getError('projects/software-statement-not-found'),
      }
  }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.softwareExample.create({
      data: {
        id: generateId('softwareExample'),
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        entityId: entity.id,
        statementId: input.statement ?? null,
        title: input.title,
        given: input.given,
        when: input.when,
        then: input.then,
        inputJson: json(input.input),
        expectedJson: json(input.expected),
        createdByUserId: actor.userId,
        createdByExecutionId: actor.executionId,
        createdAt: at,
        updatedAt: at,
      },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'software-example',
      entityId: created.id,
      eventType: 'software_example.created',
      at,
      metadata: { entityId: entity.id },
    })
    return created
  })
  return { data: serializeExample(row), error: null }
}

export async function updateExample(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  exampleId: string,
  patch: SoftwareExamplePatch
): Promise<ServiceResult<SoftwareExample>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  if (patch.confirmed !== undefined) {
    const refusal = requirePerson(actor)
    if (refusal) return { data: null, error: refusal }
  }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.softwareExample.findFirst({
      where: {
        id: exampleId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
    })
    if (!current)
      return { error: getError('projects/software-example-not-found') }
    if (current.revision !== patch.expectedRevision)
      return { error: getError('projects/knowledge-conflict') }
    // Only a value that differs from the stored one is an edit: a PATCH that
    // repeats the current values changes nothing and keeps the confirmation.
    const edited =
      (patch.title !== undefined && patch.title !== current.title) ||
      (patch.given !== undefined && patch.given !== current.given) ||
      (patch.when !== undefined && patch.when !== current.when) ||
      (patch.then !== undefined && patch.then !== current.then) ||
      (patch.statement !== undefined &&
        (patch.statement ?? null) !== current.statementId) ||
      (patch.input !== undefined &&
        !isDeepStrictEqual(patch.input ?? null, current.inputJson ?? null)) ||
      (patch.expected !== undefined &&
        !isDeepStrictEqual(
          patch.expected ?? null,
          current.expectedJson ?? null
        ))
    if (patch.statement) {
      const statement = await tx.softwareStatement.findFirst({
        where: {
          id: patch.statement,
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          entityId: current.entityId,
          archivedAt: null,
        },
        select: { id: true },
      })
      if (!statement)
        return { error: getError('projects/software-statement-not-found') }
    }
    // Repeating the stored values changes nothing: no revision, no timestamp,
    // no event.
    if (!edited && patch.confirmed === undefined) return { row: current }
    // Once a person confirms an example, only a person may change it.
    if (current.confirmedAt !== null && edited) {
      const refusal = requirePerson(actor)
      if (refusal) return { error: refusal }
    }
    const claimed = await tx.softwareExample.updateMany({
      where: { id: current.id, revision: current.revision },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.given !== undefined ? { given: patch.given } : {}),
        ...(patch.when !== undefined ? { when: patch.when } : {}),
        ...(patch.then !== undefined ? { then: patch.then } : {}),
        ...(patch.statement !== undefined
          ? { statementId: patch.statement ?? null }
          : {}),
        ...(patch.input !== undefined
          ? { inputJson: json(patch.input) ?? Prisma.DbNull }
          : {}),
        ...(patch.expected !== undefined
          ? { expectedJson: json(patch.expected) ?? Prisma.DbNull }
          : {}),
        // A changed example is no longer the one a person confirmed.
        ...(edited && patch.confirmed === undefined
          ? { confirmedByUserId: null, confirmedAt: null }
          : {}),
        ...(patch.confirmed !== undefined
          ? patch.confirmed && isPerson(actor)
            ? { confirmedByUserId: actor.userId, confirmedAt: at }
            : { confirmedByUserId: null, confirmedAt: null }
          : {}),
        revision: current.revision + 1,
        updatedAt: at,
      },
    })
    if (claimed.count !== 1)
      return { error: getError('projects/knowledge-conflict') }
    const row = await tx.softwareExample.findUniqueOrThrow({
      where: { id: current.id },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'software-example',
      entityId: row.id,
      eventType:
        patch.confirmed !== undefined
          ? 'software_example.confirmed'
          : 'software_example.updated',
      at,
      metadata: { revision: row.revision },
    })
    return { row }
  })
  if ('error' in outcome && outcome.error)
    return { data: null, error: outcome.error }
  return {
    data: serializeExample((outcome as { row: ExampleRow }).row),
    error: null,
  }
}

export async function getExample(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  exampleId: string
): Promise<ServiceResult<SoftwareExample>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await prisma.softwareExample.findFirst({
    where: {
      id: exampleId,
      tenantId: resolved.scope.tenantId,
      projectId: resolved.scope.projectId,
    },
  })
  return row
    ? { data: serializeExample(row), error: null }
    : { data: null, error: getError('projects/software-example-not-found') }
}

export async function listExamples(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  filters: {
    entity?: string
    statement?: string
    limit?: number
    after?: string
  }
) {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = filters.entity
    ? await resolveEntity(prisma, scope, filters.entity)
    : null
  if (filters.entity && !entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  if (
    filters.after &&
    !(await prisma.softwareExample.findFirst({
      where: {
        id: filters.after,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true },
    }))
  ) {
    return {
      data: pageOf<SoftwareExample>(
        [],
        limit,
        `/projects/${scope.projectId}/examples`
      ),
      error: null,
    }
  }
  const rows = await prisma.softwareExample.findMany({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      ...(entity ? { entityId: entity.id } : {}),
      ...(filters.statement ? { statementId: filters.statement } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, `/projects/${scope.projectId}/examples`)
  return {
    data: { ...page, data: page.data.map(serializeExample) },
    error: null,
  }
}

// -- Settings ---------------------------------------------------------------

type SettingRow = Prisma.SoftwareSettingGetPayload<object>

export function serializeSetting(row: SettingRow): SoftwareSetting {
  return {
    object: 'projects.software-setting',
    id: row.id,
    projectId: row.projectId,
    entityId: row.entityId,
    scope: row.scope as SoftwareSetting['scope'],
    valueType: row.valueType as SoftwareSetting['valueType'],
    defaultValue: row.defaultValue ?? null,
    allowedValues: row.allowedValues ?? null,
    owningService: row.owningService,
    storageLocation: row.storageLocation,
    precedence: row.precedence,
    readPermission: row.readPermission,
    changePermission: row.changePermission,
    effectOnExisting:
      row.effectOnExisting as SoftwareSetting['effectOnExisting'],
    revision: row.revision,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

/** One definition per setting entity: the first write creates it, a later write replaces it. */
export async function upsertSetting(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: SoftwareSettingInput
): Promise<ServiceResult<SoftwareSetting>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = await resolveEntity(prisma, scope, input.entity)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  if (entity.kind !== 'setting')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'entity',
        description:
          'A setting definition belongs to an entity of kind setting.',
      }),
    }
  const at = toDbUnixSeconds(nowUnixSeconds())
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const current = await tx.softwareSetting.findUnique({
        where: {
          tenantId_entityId: { tenantId: scope.tenantId, entityId: entity.id },
        },
      })
      if (
        input.expectedRevision !== undefined &&
        (!current || current.revision !== input.expectedRevision)
      )
        return { error: getError('projects/knowledge-conflict') }
      const values = {
        scope: input.scope ?? current?.scope ?? 'organization',
        valueType: input.valueType,
        defaultValue:
          input.defaultValue === undefined || input.defaultValue === null
            ? Prisma.DbNull
            : (input.defaultValue as Prisma.InputJsonValue),
        allowedValues:
          input.allowedValues === undefined || input.allowedValues === null
            ? Prisma.DbNull
            : (input.allowedValues as Prisma.InputJsonValue),
        owningService: input.owningService ?? null,
        storageLocation: input.storageLocation ?? null,
        precedence: input.precedence ?? [],
        readPermission: input.readPermission ?? null,
        changePermission: input.changePermission ?? null,
        effectOnExisting: input.effectOnExisting ?? 'none',
        updatedAt: at,
      }
      let row: SettingRow
      if (current) {
        const claimed = await tx.softwareSetting.updateMany({
          where: { id: current.id, revision: current.revision },
          data: { ...values, revision: current.revision + 1 },
        })
        if (claimed.count !== 1)
          return { error: getError('projects/knowledge-conflict') }
        row = await tx.softwareSetting.findUniqueOrThrow({
          where: { id: current.id },
        })
      } else {
        row = await tx.softwareSetting.create({
          data: {
            id: generateId('softwareSetting'),
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            entityId: entity.id,
            createdByUserId: actor.userId,
            createdByExecutionId: actor.executionId,
            createdAt: at,
            ...values,
          },
        })
      }
      await recordKnowledgeEvent(tx, {
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        actor,
        entityType: 'software-setting',
        entityId: row.id,
        eventType: current
          ? 'software_setting.updated'
          : 'software_setting.created',
        at,
        metadata: { entityId: entity.id, revision: row.revision },
      })
      return { row }
    })
    if ('error' in outcome && outcome.error)
      return { data: null, error: outcome.error }
    return {
      data: serializeSetting((outcome as { row: SettingRow }).row),
      error: null,
    }
  } catch (error) {
    if (isUniqueViolation(error))
      return { data: null, error: getError('projects/knowledge-conflict') }
    throw error
  }
}

export async function getSetting(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  entityRef: string
): Promise<ServiceResult<SoftwareSetting>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const entity = await resolveEntity(prisma, resolved.scope, entityRef)
  const row = entity
    ? await prisma.softwareSetting.findUnique({
        where: {
          tenantId_entityId: {
            tenantId: resolved.scope.tenantId,
            entityId: entity.id,
          },
        },
      })
    : null
  return row
    ? { data: serializeSetting(row), error: null }
    : { data: null, error: getError('projects/software-setting-not-found') }
}

export async function listSettings(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  filters: { limit?: number; after?: string }
) {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  if (
    filters.after &&
    !(await prisma.softwareSetting.findFirst({
      where: {
        id: filters.after,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true },
    }))
  ) {
    return {
      data: pageOf<SoftwareSetting>(
        [],
        limit,
        `/projects/${scope.projectId}/settings`
      ),
      error: null,
    }
  }
  const rows = await prisma.softwareSetting.findMany({
    where: { tenantId: scope.tenantId, projectId: scope.projectId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, `/projects/${scope.projectId}/settings`)
  return {
    data: { ...page, data: page.data.map(serializeSetting) },
    error: null,
  }
}

// -- Lifecycles -------------------------------------------------------------

async function readLifecycle(
  tenantId: string,
  projectId: string,
  entityId: string
): Promise<LifecycleDefinition | null> {
  const [states, transitions] = await Promise.all([
    prisma.lifecycleState.findMany({
      where: { tenantId, entityId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    }),
    prisma.lifecycleTransition.findMany({
      where: { tenantId, entityId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  ])
  if (states.length === 0) return null
  const keyOf = new Map(states.map((state) => [state.id, state.key]))
  return {
    object: 'projects.lifecycle-definition',
    projectId,
    entityId,
    states: states.map((state) => ({
      id: state.id,
      key: state.key,
      label: state.label,
      meaning: state.meaning,
      terminal: state.terminal,
      derived: state.derived,
      position: state.position,
    })),
    transitions: transitions.map((transition) => ({
      id: transition.id,
      from: keyOf.get(transition.fromStateId) ?? '',
      to: keyOf.get(transition.toStateId) ?? '',
      trigger: transition.trigger,
      guard: transition.guard,
      permission: transition.permission,
      effects: transition.effects,
      allowed: transition.allowed,
    })),
    updatedAt: Math.max(
      0,
      ...states.map((state) => Number(state.updatedAt)),
      ...transitions.map((transition) => Number(transition.updatedAt))
    ),
  }
}

export function lifecycleOf(
  tenantId: string,
  projectId: string,
  entityId: string
) {
  return readLifecycle(tenantId, projectId, entityId)
}

/** The whole definition replaces the earlier one in one transaction. */
export async function replaceLifecycle(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: LifecycleDefinitionInput
): Promise<ServiceResult<LifecycleDefinition>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = await resolveEntity(prisma, scope, input.entity)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  if (entity.kind !== 'lifecycle')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'entity',
        description: 'A lifecycle belongs to an entity of kind lifecycle.',
      }),
    }
  const keys = input.states.map((state) => state.key)
  if (new Set(keys).size !== keys.length)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'states',
        description: 'Each state needs its own key.',
      }),
    }
  for (const transition of input.transitions ?? [])
    if (!keys.includes(transition.from) || !keys.includes(transition.to))
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'transitions',
          description: `Transition ${transition.from} to ${transition.to} names a state that is not defined.`,
        }),
      }
  const transitionKey = (from: string, to: string, trigger: string) =>
    JSON.stringify([from, to, trigger])
  const transitionKeys = (input.transitions ?? []).map((t) =>
    transitionKey(t.from, t.to, t.trigger)
  )
  if (new Set(transitionKeys).size !== transitionKeys.length)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'transitions',
        description: 'Each transition needs its own from, to and trigger.',
      }),
    }
  const at = toDbUnixSeconds(nowUnixSeconds())
  await prisma.$transaction(async (tx) => {
    // Edit in place: a state keeps its ID by key, a transition by from, to and
    // trigger, so bindings and references to them survive an edit.
    const existingStates = await tx.lifecycleState.findMany({
      where: { tenantId: scope.tenantId, entityId: entity.id },
      select: { id: true, key: true },
    })
    const existingTransitions = await tx.lifecycleTransition.findMany({
      where: { tenantId: scope.tenantId, entityId: entity.id },
      select: { id: true, fromStateId: true, toStateId: true, trigger: true },
    })
    const stateIdByKey = new Map(existingStates.map((row) => [row.key, row.id]))
    const keptStateIds = new Set<string>()
    const keptTransitionIds = new Set<string>()
    const ids = new Map<string, string>()
    // Drop transitions that are gone first (they may point at removed states).
    const wanted = new Set(
      (input.transitions ?? []).map((t) => {
        const from = stateIdByKey.get(t.from)
        const to = stateIdByKey.get(t.to)
        return from && to ? transitionKey(from, to, t.trigger) : null
      })
    )
    const goneTransitions = existingTransitions.filter(
      (row) => !wanted.has(transitionKey(row.fromStateId, row.toStateId, row.trigger))
    )
    if (goneTransitions.length > 0) {
      const goneIds = goneTransitions.map((row) => row.id)
      await tx.softwareBindingLink.deleteMany({
        where: {
          tenantId: scope.tenantId,
          ownerType: 'transition',
          ownerId: { in: goneIds },
        },
      })
      await tx.lifecycleTransition.deleteMany({
        where: { tenantId: scope.tenantId, id: { in: goneIds } },
      })
    }
    for (const [position, state] of input.states.entries()) {
      const existing = stateIdByKey.get(state.key)
      const fields = {
        label: state.label,
        meaning: state.meaning,
        terminal: state.terminal ?? false,
        derived: state.derived ?? false,
        position,
        updatedAt: at,
      }
      if (existing) {
        await tx.lifecycleState.update({
          where: { tenantId_id: { tenantId: scope.tenantId, id: existing } },
          data: fields,
        })
        ids.set(state.key, existing)
        keptStateIds.add(existing)
        continue
      }
      const id = generateId('lifecycleState')
      ids.set(state.key, id)
      await tx.lifecycleState.create({
        data: {
          id,
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          entityId: entity.id,
          key: state.key,
          createdAt: at,
          ...fields,
        },
      })
    }
    const removedStates = existingStates
      .filter((row) => !keptStateIds.has(row.id))
      .map((row) => row.id)
    if (removedStates.length > 0)
      await tx.lifecycleState.deleteMany({
        where: { tenantId: scope.tenantId, id: { in: removedStates } },
      })
    for (const transition of input.transitions ?? []) {
      const fromStateId = ids.get(transition.from)!
      const toStateId = ids.get(transition.to)!
      const existing = existingTransitions.find(
        (row) =>
          row.fromStateId === fromStateId &&
          row.toStateId === toStateId &&
          row.trigger === transition.trigger
      )
      const fields = {
        guard: transition.guard ?? null,
        permission: transition.permission ?? null,
        effects: transition.effects ?? [],
        allowed: transition.allowed ?? true,
        updatedAt: at,
      }
      if (existing && !keptTransitionIds.has(existing.id)) {
        keptTransitionIds.add(existing.id)
        await tx.lifecycleTransition.update({
          where: { tenantId_id: { tenantId: scope.tenantId, id: existing.id } },
          data: fields,
        })
        continue
      }
      await tx.lifecycleTransition.create({
        data: {
          id: generateId('lifecycleTransition'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          entityId: entity.id,
          fromStateId,
          toStateId,
          trigger: transition.trigger,
          createdAt: at,
          ...fields,
        },
      })
    }
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'software-entity',
      entityId: entity.id,
      eventType: 'software_lifecycle.replaced',
      at,
      metadata: {
        states: input.states.length,
        transitions: input.transitions?.length ?? 0,
      },
    })
  })
  const lifecycle = await readLifecycle(
    scope.tenantId,
    scope.projectId,
    entity.id
  )
  return { data: lifecycle!, error: null }
}

export async function getLifecycle(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  entityRef: string
): Promise<ServiceResult<LifecycleDefinition>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const entity = await resolveEntity(prisma, resolved.scope, entityRef)
  const lifecycle = entity
    ? await readLifecycle(
        resolved.scope.tenantId,
        resolved.scope.projectId,
        entity.id
      )
    : null
  return lifecycle
    ? { data: lifecycle, error: null }
    : { data: null, error: getError('projects/software-lifecycle-not-found') }
}

export async function listLifecycles(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  filters: { limit?: number; after?: string }
) {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  if (
    filters.after &&
    !(await prisma.softwareEntity.findFirst({
      where: {
        id: filters.after,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        kind: 'lifecycle',
        archivedAt: null,
      },
      select: { id: true },
    }))
  ) {
    return {
      data: {
        object: 'list' as const,
        data: [] as LifecycleDefinition[],
        has_more: false,
        total_count: null,
        url: `/projects/${scope.projectId}/lifecycles`,
      },
      error: null,
    }
  }
  const entities = await prisma.softwareEntity.findMany({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      kind: 'lifecycle',
      archivedAt: null,
    },
    select: { id: true },
    orderBy: { id: 'asc' },
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(
    entities,
    limit,
    `/projects/${scope.projectId}/lifecycles`
  )
  const lifecycles = await Promise.all(
    page.data.map((entity) =>
      readLifecycle(scope.tenantId, scope.projectId, entity.id)
    )
  )
  return {
    data: {
      ...page,
      data: lifecycles.filter(
        (value): value is LifecycleDefinition => value !== null
      ),
    },
    error: null,
  }
}
