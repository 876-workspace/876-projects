import {
  EXTERNAL_WORKER_LABELS,
  externalWorkerHarnessSchema,
  externalWorkerModel,
  type CreateWorkHandoffBody,
  type IssuedWorkHandoff,
  type ReplaceWorkHandoffKeyBody,
  type WorkHandoff,
  type WorkHandoffCloseReason,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { isBriefClosedForAttempts } from '../delivery/brief-attempts.js'
import { endHandoffExecutions } from '../delivery/delivery.execution-sweep.js'
import {
  recordDeliveryEvent,
  resolveEnabledTenant,
  resolveEventActor,
  type ServiceResult,
} from '../delivery/index.js'
import { releaseForExecutions } from '../issue-claims/index.js'
import { issueHandoffKey } from './work-handoffs.key.js'
import * as repository from './work-handoffs.repository.js'
import type { ListWorkHandoffsInput } from './work-handoffs.schemas.js'
import { serializeWorkHandoff } from './work-handoffs.serializers.js'

type Failure = { data: null; error: ProjectsError }

function fail(...args: Parameters<typeof getError>): Failure {
  return { data: null, error: getError(...args) }
}

function now(): bigint {
  return toDbUnixSeconds(nowUnixSeconds())
}

function agentName(harnessKey: string): string {
  const harness = externalWorkerHarnessSchema.safeParse(harnessKey)
  return harness.success ? EXTERNAL_WORKER_LABELS[harness.data] : harnessKey
}

function takenError(
  item: NonNullable<Awaited<ReturnType<typeof repository.findOpenItem>>>
): Failure {
  return fail('projects/work-handoff-brief-taken', {
    param: 'briefIds',
    params: {
      briefKey: item.brief.key,
      agent: agentName(item.handoff.harnessKey),
    },
  })
}

type PlacedBrief = repository.HandoffBriefRow & {
  projectId: string
  plan: { id: string; title: string } | null
  issueId: string | null
}

/** The public shapes, with which of their pull requests are merged. */
async function present(
  tenantId: string,
  rows: repository.WorkHandoffRow[],
  tx?: Prisma.TransactionClient
): Promise<WorkHandoff[]> {
  const merged = await repository.mergedPullRequestKeys(
    tenantId,
    rows.flatMap((row) =>
      row.items.flatMap(({ pullRequestUrl }) => pullRequestUrl ?? [])
    ),
    tx
  )
  return rows.map((row) => serializeWorkHandoff(row, undefined, merged))
}

async function presentOne(
  row: repository.WorkHandoffRow,
  tx?: Prisma.TransactionClient
): Promise<WorkHandoff> {
  const [handoff] = await present(row.tenantId, [row], tx)
  return handoff!
}

/** Resolves the project, plan and Issue of a Brief through its phase, else its Run. */
function placeBrief(brief: repository.HandoffBriefRow): PlacedBrief {
  // A database CHECK keeps every Brief on a Run or a phase.
  const projectId = brief.run?.projectId ?? brief.phase?.projectId
  if (!projectId) throw new Error(`Brief ${brief.id} has no Run and no phase`)
  return {
    ...brief,
    projectId,
    plan: brief.phase?.plan ?? brief.run?.plan ?? null,
    issueId: brief.phase?.issues[0]?.issueId ?? brief.run?.issueId ?? null,
  }
}

function sharedPlan(briefs: PlacedBrief[]): PlacedBrief['plan'] {
  const plan = briefs[0]!.plan
  return briefs.every((brief) => brief.plan?.id === plan?.id) ? plan : null
}

export type CreateWorkHandoffOptions = {
  createdByUserId: string | null
  /** The caller's write access to one project, or the error that hides it. */
  projectWriteError: (projectId: string) => Promise<ProjectsError | null>
}

export async function createWorkHandoff(
  organizationId: string,
  input: CreateWorkHandoffBody,
  options: CreateWorkHandoffOptions
): Promise<ServiceResult<IssuedWorkHandoff>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  try {
    return await repository.withTransaction((tx) =>
      createInTransaction(tx, tenantId, input, options)
    )
  } catch (error) {
    // Two handoffs reached the same Brief together and the partial unique index
    // kept the first one.
    if (!repository.isUniqueViolation(error)) throw error
    const holder = await repository.findOpenItem(tenantId, input.briefIds)
    if (!holder) throw error
    return takenError(holder)
  }
}

async function createInTransaction(
  tx: Prisma.TransactionClient,
  tenantId: string,
  input: CreateWorkHandoffBody,
  options: CreateWorkHandoffOptions
): Promise<ServiceResult<IssuedWorkHandoff>> {
  const rows = new Map(
    (await repository.listBriefs(tx, tenantId, input.briefIds)).map((row) => [
      row.id,
      placeBrief(row),
    ])
  )
  const briefs = input.briefIds.flatMap((id) => rows.get(id) ?? [])
  if (briefs.length !== input.briefIds.length)
    return fail('projects/brief-not-found', { param: 'briefIds' })

  const projectIds = [...new Set(briefs.map((brief) => brief.projectId))]
  for (const projectId of projectIds) {
    const denied = await options.projectWriteError(projectId)
    if (denied) return { data: null, error: denied }
  }
  if (projectIds.length > 1)
    return fail('projects/work-handoff-mixed-projects', { param: 'briefIds' })

  const closed = briefs.find(isBriefClosedForAttempts)
  if (closed)
    return fail('projects/brief-closed', {
      param: 'briefIds',
      params: { briefKey: closed.key },
    })
  const holder = await repository.findOpenItem(tenantId, input.briefIds, tx)
  if (holder) return takenError(holder)
  const model = externalWorkerModel(input.harness, input.model)
  if (model === null)
    return fail('projects/invalid-request', { param: 'model' })

  if (
    input.createdByExecutionId &&
    !(await repository.executionExists(
      tx,
      tenantId,
      input.createdByExecutionId
    ))
  )
    return fail('projects/execution-not-found', {
      param: 'createdByExecutionId',
    })

  const timestamp = now()
  const first = briefs[0]!
  const plan = sharedPlan(briefs)
  const issued = input.withKey
    ? issueHandoffKey(timestamp, input.expiresInDays)
    : null
  const row = await repository.createHandoff(
    tx,
    {
      id: generateId('workHandoff'),
      tenantId,
      projectId: first.projectId,
      planId: plan?.id ?? null,
      title: input.title ?? plan?.title ?? first.title,
      harnessKey: input.harness,
      model,
      ...issued?.columns,
      createdByUserId: options.createdByUserId,
      createdByExecutionId: input.createdByExecutionId ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    briefs.map((brief, index) => ({
      id: generateId('workHandoffItem'),
      briefId: brief.id,
      issueId: brief.issueId,
      position: index + 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    }))
  )
  // An event names a Run and an Issue, but a phase Brief may have neither yet.
  // The handoff stands in for the missing one, as delegation tokens do.
  await recordDeliveryEvent(
    tenantId,
    {
      projectId: row.projectId,
      runId: first.runId ?? row.id,
      issueId: first.issueId ?? row.id,
      subjectType: 'work-handoff',
      subjectId: row.id,
      eventType: 'work-handoff.created',
      ...resolveEventActor({
        acceptedByUserId: options.createdByUserId,
        executionId: input.createdByExecutionId,
      }),
      metadata: {
        harness: input.harness,
        model: model || null,
        briefCount: briefs.length,
      },
    },
    tx
  )
  return {
    data: { handoff: await presentOne(row, tx), key: issued?.key ?? null },
    error: null,
  }
}

export async function listWorkHandoffs(
  organizationId: string,
  query: ListWorkHandoffsInput,
  readableProjectIds?: ReadonlySet<string>
): Promise<ServiceResult<{ items: WorkHandoff[]; hasMore: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const rows = await repository.listHandoffs(
    tenant.data.id,
    query,
    readableProjectIds
  )
  return {
    data: {
      items: await present(tenant.data.id, rows.slice(0, query.limit)),
      hasMore: rows.length > query.limit,
    },
    error: null,
  }
}

export async function retrieveWorkHandoff(
  organizationId: string,
  handoffId: string
): Promise<ServiceResult<WorkHandoff>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const row = await repository.retrieveHandoff(tenant.data.id, handoffId)
  return row
    ? { data: await presentOne(row), error: null }
    : fail('projects/work-handoff-not-found')
}

/** Runs one change with the handoff locked, so it cannot race an agent's request. */
async function changeHandoff<T>(
  organizationId: string,
  handoffId: string,
  change: (
    tx: Prisma.TransactionClient,
    row: repository.WorkHandoffRow,
    timestamp: bigint
  ) => Promise<ServiceResult<T>>
): Promise<ServiceResult<T>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  return repository.withTransaction(async (tx) => {
    const row = await repository.lockHandoff(tx, tenantId, handoffId)
    if (!row) return fail('projects/work-handoff-not-found')
    return change(tx, row, now())
  })
}

export async function replaceWorkHandoffKey(
  organizationId: string,
  handoffId: string,
  input: ReplaceWorkHandoffKeyBody
): Promise<ServiceResult<IssuedWorkHandoff>> {
  return changeHandoff(
    organizationId,
    handoffId,
    async (tx, row, timestamp) => {
      if (row.status === 'closed') return fail('projects/work-handoff-closed')
      const issued = issueHandoffKey(timestamp, input.expiresInDays)
      const updated = await repository.updateHandoff(tx, row.tenantId, row.id, {
        ...issued.columns,
        updatedAt: timestamp,
      })
      return {
        data: { handoff: await presentOne(updated, tx), key: issued.key },
        error: null,
      }
    }
  )
}

/**
 * Stops the key and keeps the handoff open. Repeating it changes nothing. A
 * finished handoff's key still replaces reports for a day, so it can be stopped too.
 */
export async function revokeWorkHandoffKey(
  organizationId: string,
  handoffId: string
): Promise<ServiceResult<WorkHandoff>> {
  return changeHandoff(
    organizationId,
    handoffId,
    async (tx, row, timestamp) => {
      if (row.keyHash === null || row.keyRevokedAt !== null)
        return { data: await presentOne(row, tx), error: null }
      const updated = await repository.updateHandoff(tx, row.tenantId, row.id, {
        keyRevokedAt: timestamp,
        updatedAt: timestamp,
      })
      return { data: await presentOne(updated, tx), error: null }
    }
  )
}

/**
 * Closes a locked, open handoff: unfinished items go back, the key stops, and
 * the sessions and claims of those items end. The Issues keep their status.
 */
export async function closeLockedHandoff(
  tx: Prisma.TransactionClient,
  row: repository.WorkHandoffRow,
  closeReason: WorkHandoffCloseReason,
  timestamp: bigint
): Promise<repository.WorkHandoffRow> {
  const { tenantId, id } = row
  await repository.lockSessions(
    tx,
    tenantId,
    row.items.flatMap(({ executionId }) => executionId ?? [])
  )
  const executionIds = await repository.releaseOpenItems(
    tx,
    tenantId,
    id,
    timestamp
  )
  await endHandoffExecutions(
    tx,
    tenantId,
    timestamp,
    executionIds,
    closeReason === 'expired' ? 'The handoff expired' : 'The handoff was closed'
  )
  await releaseForExecutions(tx, tenantId, executionIds, 'ended', timestamp)
  return repository.updateHandoff(tx, tenantId, id, {
    status: 'closed',
    closeReason,
    closedAt: timestamp,
    updatedAt: timestamp,
    ...(row.keyHash !== null && row.keyRevokedAt === null
      ? { keyRevokedAt: timestamp }
      : {}),
  })
}

export async function closeWorkHandoff(
  organizationId: string,
  handoffId: string
): Promise<ServiceResult<WorkHandoff>> {
  return changeHandoff(
    organizationId,
    handoffId,
    async (tx, row, timestamp) => {
      if (row.status === 'closed') return fail('projects/work-handoff-closed')
      const closed = await closeLockedHandoff(tx, row, 'closed', timestamp)
      return { data: await presentOne(closed, tx), error: null }
    }
  )
}
