import type { AgentSession } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import {
  hasRecentActivity,
  takeOverExecutions,
  withRunTransaction,
} from '../delivery/index.js'
import {
  TERMINAL_EXECUTION_STATUS_LIST,
  UNPLANNED_ACTOR_ID,
} from '../delivery/delivery.lifecycle.js'
import { moveLineage } from './agent-session.lineage.js'
import { ownerOf } from './agent-session.owner.js'
import * as repository from './agent-session.repository.js'

export type Takeover = { sessions: number; workers: number }

export const NO_TAKEOVER: Takeover = { sessions: 0, workers: 0 }

/**
 * An orchestrator that arrives on an Issue's Run takes over the same person's
 * idle top-level sessions there: their records end, and their open workers move
 * under it. Runs in the transaction that placed the session, under the Run lock.
 */
export async function takeOverIdleSessions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  arrival: {
    successorId: string
    runId: string
    actorUserId: string | null | undefined
    timestamp: bigint
  }
): Promise<Takeover> {
  const { successorId, runId, actorUserId, timestamp } = arrival
  const taken = await withRunTransaction(
    tenantId,
    runId,
    async (locked, run): Promise<Takeover> => {
      // The standing no-Issue Run holds unrelated sessions.
      const standing = await locked.issue.findFirst({
        where: {
          tenantId,
          id: run.issueId,
          creatorActorId: UNPLANNED_ACTOR_ID,
        },
        select: { id: true },
      })
      if (standing) return NO_TAKEOVER
      // A Brief attempt is a worker, and a queued launch has not started:
      // neither is an earlier session of this Run's orchestration.
      const others = await locked.execution.findMany({
        where: {
          tenantId,
          runId,
          parentExecutionId: null,
          briefId: null,
          id: { not: successorId },
          status: 'running',
          finishedAt: null,
          sessionOutcome: null,
        },
        select: {
          id: true,
          lastServerActivityAt: true,
          startedAt: true,
          createdAt: true,
        },
      })
      const idle = others.filter(
        (other) => !hasRecentActivity(other, timestamp)
      )
      if (!idle.length) return NO_TAKEOVER
      const facts = await repository.listOwnershipFacts(
        tenantId,
        [successorId, ...idle.map((other) => other.id)],
        locked
      )
      const owners = new Map(
        facts.map((item) => [item.id, ownerOf(item, null)])
      )
      const userId = actorUserId ?? owners.get(successorId)
      // An owner nothing records is not known to be the same person.
      const predecessorIds = userId
        ? idle
            .filter((other) => owners.get(other.id) === userId)
            .map((other) => other.id)
        : []
      if (!predecessorIds.length) return NO_TAKEOVER

      const workers = await locked.execution.findMany({
        where: {
          tenantId,
          parentExecutionId: { in: predecessorIds },
          finishedAt: null,
          sessionOutcome: null,
          status: { notIn: [...TERMINAL_EXECUTION_STATUS_LIST, 'cancelled'] },
        },
        select: { id: true, parentExecutionId: true, delegationDepth: true },
      })
      for (const worker of workers)
        await moveLineage(locked, tenantId, worker, successorId, 1)
      // A request a moved worker is waiting on goes to whoever it now answers to.
      if (workers.length)
        await locked.delegationAccessRequest.updateMany({
          where: {
            tenantId,
            executionId: { in: workers.map((worker) => worker.id) },
            parentExecutionId: { in: predecessorIds },
            status: 'pending',
          },
          data: { parentExecutionId: successorId },
        })
      await takeOverExecutions(
        locked,
        run,
        successorId,
        predecessorIds,
        timestamp
      )
      return { sessions: predecessorIds.length, workers: workers.length }
    },
    tx
  )
  return taken ?? NO_TAKEOVER
}

const count = (value: number, noun: string) =>
  `${value} ${noun}${value === 1 ? '' : 's'}`

/** Says on the answer what the arriving session took over, if anything. */
export function withTakeoverWarning(
  session: AgentSession,
  { sessions, workers }: Takeover
): AgentSession {
  if (!sessions) return session
  return {
    ...session,
    warnings: [
      ...(session.warnings ?? []),
      {
        code: 'sessions-taken-over',
        message: `Took over ${count(sessions, 'idle session')} on this Run and moved ${count(workers, 'open worker')} under this session.`,
        required: false,
      },
    ],
  }
}
