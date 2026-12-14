import type {
  ExecutionBoardReleaseQueue,
  ReleaseQueueClaim,
  ReleaseQueueEnqueue,
  ReleaseQueueFinish,
  ReleaseQueueLease,
} from '@876/projects/contracts'
import type { OperationLock } from '@876/projects/agent-daemon'
import type { ServiceResult } from '../../http/result.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  canReadProject,
  canWriteProject,
  getAccessibleProjectScope,
  type KnowledgeActor,
} from '../software/project-access.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'
import * as locks from './delivery.locks-repository.js'
import { serializeOperationLock } from './delivery.locks-service.js'

const scopeOf = (repositoryId: string) =>
  `${locks.RELEASE_LOCK_PREFIX}${repositoryId}`
const fail = (code: Parameters<typeof getError>[0]) => ({
  data: null,
  error: getError(code),
})
const ok = <T>(data: T) => ({ data, error: null })
type ReleaseAction =
  | { action: 'claim'; input: ReleaseQueueClaim }
  | { action: 'renew' | 'release'; input: ReleaseQueueLease }
  | { action: 'enqueue'; input: ReleaseQueueEnqueue }
  | { action: 'finish'; input: ReleaseQueueFinish }

export async function changeReleaseQueue(
  tenantId: string,
  repositoryId: string,
  userId: string,
  actor: KnowledgeActor,
  operation: ReleaseAction
): Promise<
  ServiceResult<
    OperationLock | { released: true } | { numbers: number[]; tag?: string }
  >
> {
  if (actor.kind !== 'person' || actor.denied || actor.userId !== userId)
    return fail('projects/forbidden')
  const scope = scopeOf(repositoryId)
  const { action, input } = operation

  const repo = await prisma.repository.findFirst({
    where: { tenantId, id: repositoryId },
    select: {
      projectLinks: {
        select: {
          project: {
            select: { id: true, tenantId: true, visibility: true },
          },
        },
      },
    },
  })
  if (!repo?.projectLinks.length) return fail('projects/repository-not-found')
  for (const { project } of repo.projectLinks) {
    if (!(await canReadProject(project, actor)))
      return fail('projects/repository-not-found')
    const access = await canWriteProject(project, actor)
    if (!access.ok) return { data: null, error: access.error }
  }

  return prisma.$transaction(async (tx) => {
    const execution = await tx.execution.findFirst({
      where: {
        tenantId,
        id: input.holderExecutionId,
        role: 'orchestrator',
        run: {
          projectId: { in: repo.projectLinks.map(({ project }) => project.id) },
        },
        harnessSession: { userId },
      },
      select: {
        status: true,
        startedAt: true,
        finishedAt: true,
        harnessSession: { select: { endedAt: true } },
        runtimeBinding: { select: { machineId: true } },
      },
    })
    if (!execution?.runtimeBinding?.machineId) return fail('projects/forbidden')
    if (
      action !== 'release' &&
      (execution.startedAt === null ||
        execution.finishedAt !== null ||
        execution.harnessSession?.endedAt !== null ||
        isTerminalExecutionStatus(execution.status))
    )
      return fail('projects/execution-terminal')

    const claim = {
      scope,
      holderExecutionId: input.holderExecutionId,
      machineId: execution.runtimeBinding.machineId,
      ttlSeconds: input.ttlSeconds ?? 90,
    }
    if (operation.action === 'claim') {
      const row = await locks.acquire(tenantId, claim, tx)
      return row
        ? ok(serializeOperationLock(row))
        : fail('projects/operation-lock-held')
    }

    const lease = { ...claim, fencingToken: operation.input.fencingToken }
    if (operation.action === 'renew') {
      const row = await locks.renew(tenantId, lease, tx)
      return row
        ? ok(serializeOperationLock(row))
        : fail('projects/operation-lock-lost')
    }
    if (operation.action === 'release') {
      return (await locks.release(tenantId, lease, tx))
        ? ok({ released: true as const })
        : fail('projects/operation-lock-lost')
    }
    const held = await locks.hold(tenantId, lease, tx)
    if (!held) return fail('projects/operation-lock-lost')

    if (operation.action === 'enqueue') {
      const numbers = [...new Set(operation.input.numbers)].sort(
        (a, b) => a - b
      )
      const count = await tx.codePullRequest.count({
        where: {
          tenantId,
          repositoryId,
          number: { in: numbers },
          state: 'merged',
          mergedAt: { not: null },
        },
      })
      if (count !== numbers.length)
        return fail('projects/github-pull-request-not-found')
      await tx.repositoryReleaseMerge.createMany({
        data: numbers.map((number) => ({
          tenantId,
          repositoryId,
          number,
          queuedByExecutionId: input.holderExecutionId,
        })),
        skipDuplicates: true,
      })
      const pending = await tx.repositoryReleaseMerge.findMany({
        where: {
          tenantId,
          repositoryId,
          number: { in: numbers },
          shippedAt: null,
        },
        select: { number: true },
        orderBy: { number: 'asc' },
      })
      return ok({ numbers: pending.map(({ number }) => number) })
    }

    if (operation.action !== 'finish') return fail('projects/invalid-request')
    const deployment = await tx.deployment.findFirst({
      where: {
        tenantId,
        id: operation.input.deploymentId,
        environment: 'production',
        status: 'succeeded',
        actorUserId: userId,
        startedAt: { gt: held.acquiredAt },
        finishedAt: { not: null },
        release: {
          status: 'released',
          releaseUnit: { repositoryId },
          tag: { not: null },
        },
      },
      select: {
        id: true,
        startedAt: true,
        finishedAt: true,
        release: {
          select: {
            tag: true,
            changeEntries: {
              select: { commitSha: true, pullRequestUrl: true },
            },
          },
        },
      },
    })
    if (
      !deployment?.release.tag?.trim() ||
      deployment.finishedAt === null ||
      deployment.finishedAt < deployment.startedAt ||
      deployment.finishedAt > BigInt(Math.floor(Date.now() / 1000))
    )
      return fail('projects/deployment-not-found')

    const urls = deployment.release.changeEntries.flatMap((entry) =>
      entry.pullRequestUrl ? [entry.pullRequestUrl] : []
    )
    const commits = deployment.release.changeEntries.flatMap((entry) =>
      entry.commitSha ? [entry.commitSha] : []
    )
    if (urls.length === 0 && commits.length === 0)
      return fail('projects/invalid-request')
    // Release the fence in this same transaction, before changing any queue rows.
    // A stale holder cannot advance the queue, even if proof gathering takes time.
    if (!(await locks.release(tenantId, lease, tx)))
      return fail('projects/operation-lock-lost')

    const shipped = await tx.repositoryReleaseMerge.updateManyAndReturn({
      where: {
        tenantId,
        repositoryId,
        shippedAt: null,
        queuedAt: { lte: deployment.startedAt },
        pullRequest: {
          state: 'merged',
          mergedAt: { lte: deployment.startedAt },
          OR: [{ url: { in: urls } }, { mergeCommitSha: { in: commits } }],
        },
      },
      data: {
        shippedTag: deployment.release.tag,
        shippedAt: deployment.finishedAt,
        deploymentId: deployment.id,
      },
      select: { number: true },
    })
    return ok({
      numbers: shipped.map(({ number }) => number).sort((a, b) => a - b),
      tag: deployment.release.tag,
    })
  })
}

export async function releaseQueuesForBoard(
  tenantId: string,
  actor: KnowledgeActor
) {
  if (actor.kind !== 'person' || actor.denied) return null
  const access = await getAccessibleProjectScope(tenantId, actor)
  const repositories = await prisma.repository.findMany({
    where: {
      tenantId,
      projectLinks: {
        some: { tenantId },
        ...(access.unrestricted
          ? {}
          : { every: { projectId: { in: [...access.readableIds] } } }),
      },
    },
    select: {
      id: true,
      name: true,
      pendingReleaseMerges: {
        where: { shippedAt: null },
        select: { number: true },
        orderBy: { number: 'asc' },
        take: 101,
      },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 101,
  })
  const visible = repositories.slice(0, 100)
  const claims = await prisma.operationLock.findMany({
    where: {
      tenantId,
      scope: { in: visible.map(({ id }) => scopeOf(id)) },
      expiresAt: { gt: BigInt(Math.floor(Date.now() / 1000)) },
    },
  })
  const byScope = new Map(claims.map((claim) => [claim.scope, claim]))
  const machines = await prisma.machine.findMany({
    where: { tenantId, id: { in: claims.map(({ machineId }) => machineId) } },
    select: { id: true, visibility: true, ownerUserId: true },
  })
  const byMachine = new Map(machines.map((machine) => [machine.id, machine]))
  const releaseQueues: ExecutionBoardReleaseQueue[] = visible.map(
    ({ id, name, pendingReleaseMerges }) => {
      const active = byScope.get(scopeOf(id))
      const machine = active ? byMachine.get(active.machineId) : null
      const showIdentity =
        machine &&
        (machine.visibility === 'organization' ||
          machine.ownerUserId === actor.userId)
      return {
        repositoryId: id,
        name,
        owner: active
          ? {
              executionId: showIdentity ? active.holderExecutionId : null,
              machineId: showIdentity ? active.machineId : null,
              expiresAt: Number(active.expiresAt),
            }
          : null,
        pendingNumbers: pendingReleaseMerges
          .slice(0, 100)
          .map(({ number }) => number),
        morePending: pendingReleaseMerges.length > 100,
      }
    }
  )
  return { releaseQueues, moreReleaseQueues: repositories.length > 100 }
}
