import { Prisma } from '../../../db/generated/prisma/client.js'
import type { AgentSession } from '@876/projects/contracts'
import { prisma } from '../../../db/index.js'
import {
  listExecutionStageEvents,
  readRunAttempts,
  readRunMilestones,
} from '../../delivery/index.js'
import {
  sessionInclude,
  type RuntimeEventInput,
  type RuntimeInputs,
  type RuntimeItemInput,
  type SessionRow,
} from '../agent-session.mapper.js'
import * as repository from '../agent-session.repository.js'
import type { SessionDetails } from '../agent-session.tree-repository.js'
import {
  nameModels,
  TELEMETRY_LOST_MS,
  treeWithReports,
} from '../agent-session.service.js'

/**
 * A session read the long way: every row of its Run and the whole runtime
 * history, through plain queries that share nothing with the bounded reads.
 * It exists to check those reads against.
 */
export async function readSessionFromWholeRun(
  tenantId: string,
  id: string
): Promise<AgentSession> {
  const tx = prisma as unknown as Prisma.TransactionClient
  const at = Date.now()
  const { runId } = await prisma.execution.findFirstOrThrow({
    where: { tenantId, id },
    select: { runId: true },
  })
  const rows = await listRun(tx, tenantId, runId)
  const executionIds = rows.map((row) => row.id)
  const runIds = [...new Set(rows.map((row) => row.runId))]
  const tree = treeWithReports(rows, {
    telemetryLost: await telemetryLostExecutions(tx, tenantId, rows),
    reports: await repository.reports(tx, tenantId, executionIds),
    accessRequests: await repository.accessRequests(
      tx,
      tenantId,
      executionIds,
      BigInt(Math.floor(at / 1000))
    ),
    stageEvents: (await listExecutionStageEvents(
      tx,
      tenantId,
      executionIds
    )) as SessionDetails['stageEvents'],
    runtimeInputs: await loadRuntimeInputs(tx, tenantId, executionIds),
    milestones: await readRunMilestones(tenantId, runIds, tx),
    attempts: await readRunAttempts(tenantId, runIds, tx),
    at,
  })
  await nameModels(tx, tree, rows)
  const find = (sessions: AgentSession[]): AgentSession | undefined => {
    for (const session of sessions) {
      const found = session.id === id ? session : find(session.children ?? [])
      if (found) return found
    }
  }
  return find(tree)!
}

const sessionRun = {
  executions: { some: { sessionTitle: { not: null } } },
} satisfies Prisma.RunWhereInput
const sessionExecution = {
  OR: [
    {
      run: sessionRun,
      OR: [
        { sessionTitle: { not: null } },
        { startedAt: { not: null } },
        { parentExecutionId: { not: null } },
      ],
    },
    { parentExecutionId: { not: null } },
    { children: { some: {} } },
  ],
} satisfies Prisma.ExecutionWhereInput

async function listRun(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) {
  const initial = await tx.execution.findMany({
    where: {
      tenantId,
      OR: [{ runId, ...sessionExecution }, { parent: { tenantId, runId } }],
    },
    include: sessionInclude,
  })
  if (initial.length === 0) return initial
  const byId = new Map(initial.map((row) => [row.id, row]))
  let frontier = initial
    .filter((row) => row.runId !== runId)
    .map((row) => row.id)
  for (let depth = 0; depth < 10; depth++) {
    const missingParents = [
      ...new Set(
        [...byId.values()]
          .map((row) => row.parentExecutionId)
          .filter(
            (parentId): parentId is string =>
              parentId !== null && !byId.has(parentId)
          )
      ),
    ]
    if (frontier.length === 0 && missingParents.length === 0) break
    const or: Prisma.ExecutionWhereInput[] = []
    if (frontier.length > 0) or.push({ parentExecutionId: { in: frontier } })
    if (missingParents.length > 0) or.push({ id: { in: missingParents } })
    const next = await tx.execution.findMany({
      where: {
        tenantId,
        id: { notIn: [...byId.keys()] },
        OR: or,
      },
      include: sessionInclude,
    })
    if (next.length === 0) break
    frontier = []
    for (const row of next) {
      if (!byId.has(row.id)) {
        byId.set(row.id, row)
        frontier.push(row.id)
      }
    }
  }
  return [...byId.values()]
}

async function telemetryLostExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  rows: SessionRow[]
): Promise<Set<string>> {
  const bindings = await tx.runtimeSessionBinding.findMany({
    where: {
      tenantId,
      executionId: { in: rows.map((row) => row.id) },
      endedAt: null,
    },
    include: { observer: true },
  })
  const expectFresh = (observer: (typeof bindings)[number]['observer']) => {
    const capabilities = observer.capabilitiesJson
    return (
      !observer.stoppedAt &&
      Array.isArray(capabilities) &&
      capabilities.some(
        (capability) =>
          capability !== null &&
          typeof capability === 'object' &&
          (capability as { expected?: unknown }).expected === true
      )
    )
  }
  const fresh = new Map<string, boolean[]>()
  for (const binding of bindings) {
    if (!binding.executionId || !expectFresh(binding.observer)) continue
    const healthy =
      Date.now() -
        Number(binding.observer.lastHeartbeatAt ?? binding.observer.startedAt) *
          1000 <
      TELEMETRY_LOST_MS
    fresh.set(binding.executionId, [
      ...(fresh.get(binding.executionId) ?? []),
      healthy,
    ])
  }
  return new Set(
    [...fresh]
      .filter(([, heartbeats]) => heartbeats.every((healthy) => !healthy))
      .map(([executionId]) => executionId)
  )
}

async function loadRuntimeInputs(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
): Promise<Map<string, RuntimeInputs>> {
  const byExecution = new Map<
    string,
    {
      projection: RuntimeInputs['projection']
      items: RuntimeItemInput[]
      events: RuntimeEventInput[]
    }
  >()
  if (executionIds.length === 0) return byExecution

  const projections = await tx.executionRuntimeProjection.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    select: {
      executionId: true,
      observerHealth: true,
      nativeSessionState: true,
      currentActivity: true,
      currentActivityAt: true,
      lastRuntimeEventAt: true,
      lastMcpActivityAt: true,
      quotaStateJson: true,
      openTurnStartedAt: true,
      approvalRequestedAt: true,
      approvalDecidedAt: true,
      quotaExhaustedAt: true,
    },
  })
  const items = await tx.executionItem.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    select: {
      id: true,
      executionId: true,
      kind: true,
      title: true,
      status: true,
      startedAt: true,
      endedAt: true,
      safeAttributesJson: true,
      modelCall: {
        select: { tokensIn: true, tokensOut: true, tokensCached: true },
      },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
  })
  const runtimeEvents = await tx.runtimeEvent.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    select: {
      executionId: true,
      kind: true,
      occurredAt: true,
      receivedAt: true,
      source: true,
      safeAttributesJson: true,
      archivedPayload: { select: { safeAttributesJson: true } },
    },
    orderBy: [{ occurredAt: 'desc' }, { receivedAt: 'desc' }, { id: 'desc' }],
  })

  const ensure = (executionId: string) => {
    const existing = byExecution.get(executionId)
    if (existing) return existing
    const created = {
      projection: null as RuntimeInputs['projection'],
      items: [] as RuntimeItemInput[],
      events: [] as RuntimeEventInput[],
    }
    byExecution.set(executionId, created)
    return created
  }

  for (const projection of projections) {
    ensure(projection.executionId).projection = projection
  }
  for (const item of items) {
    if (!item.executionId) continue
    ensure(item.executionId).items.push(item)
  }
  for (const event of runtimeEvents) {
    if (!event.executionId) continue
    const { archivedPayload, ...details } = event
    ensure(event.executionId).events.push({
      ...details,
      safeAttributesJson:
        details.safeAttributesJson ??
        archivedPayload?.safeAttributesJson ??
        null,
    })
  }
  return byExecution
}
