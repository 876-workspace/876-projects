import { generateId } from '../../platform/ids.js'
import { prisma } from '../../db/index.js'
import { resolveWorkerTask } from '../run-tasks/run-task.worker.repository.js'
import { withRunTransaction } from './delivery.repository.js'
import { isTerminalRunStatus } from './delivery.lifecycle.js'
import type {
  DispatchClaim,
  DispatchEnqueue,
  DispatchFinish,
  DispatchLease,
} from './delivery.dispatch-schemas.js'

export async function enqueue(
  tenantId: string,
  runId: string,
  id: string,
  input: DispatchEnqueue,
  now: bigint
) {
  return withRunTransaction(tenantId, runId, async (tx, run) => {
    const task = await resolveWorkerTask(
      tenantId,
      runId,
      input.parentExecutionId,
      input.taskId,
      tx
    )
    const brief = await tx.brief.findFirst({
      where: { tenantId, id: input.briefId, runId },
    })
    const issue = await tx.issue.findFirst({
      where: { tenantId, id: input.issueId, projectId: run.projectId },
    })
    if (!task || !brief || !issue || task.issueId !== issue.id) return null
    const config = await tx.run.findFirst({
      where: { tenantId, id: runId },
      select: { dispatchPolicy: true },
    })
    const policy =
      input.policy ??
      (Array.isArray(config?.dispatchPolicy) ? config.dispatchPolicy : [])
    if (!policy.length) return null
    if (input.dependsOn.length) {
      const count = await tx.runDispatchItem.count({
        where: { tenantId, runId, id: { in: [...new Set(input.dependsOn)] } },
      })
      if (count !== new Set(input.dependsOn).size) return null
    }
    return tx.runDispatchItem.create({
      data: {
        id,
        tenantId,
        runId,
        parentExecutionId: input.parentExecutionId,
        issueId: issue.id,
        taskId: task.id,
        briefId: brief.id,
        priority: input.priority,
        dependsOn: input.dependsOn,
        spec: input.spec,
        policy,
        createdAt: now,
        updatedAt: now,
      },
    })
  })
}

export async function list(
  tenantId: string,
  runId: string,
  parentExecutionId: string
) {
  return prisma.runDispatchItem.findMany({
    where: { tenantId, runId, parentExecutionId },
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: { attempts: { orderBy: { attemptNumber: 'asc' } } },
  })
}

export async function retry(
  tenantId: string,
  runId: string,
  itemId: string,
  parentExecutionId: string,
  additionalPolicy: NonNullable<DispatchEnqueue['policy']>,
  now: bigint
) {
  return withRunTransaction(tenantId, runId, async (tx, run) => {
    if (isTerminalRunStatus(run.status)) return null
    const item = await tx.runDispatchItem.findFirst({
      where: {
        id: itemId,
        tenantId,
        runId,
        parentExecutionId,
        state: 'blocked',
      },
    })
    if (!item || !Array.isArray(item.policy)) return null
    const policy = [...item.policy, ...additionalPolicy]
    if (item.attemptCount >= policy.length) return null
    return tx.runDispatchItem.update({
      where: { id: item.id },
      data: { policy, state: 'queued', updatedAt: now },
    })
  })
}

export async function configure(
  tenantId: string,
  runId: string,
  input: {
    concurrency?: number
    maxDelegationDepth?: number
    profiles?: Record<string, string>
    policy?: NonNullable<DispatchEnqueue['policy']>
  }
) {
  return withRunTransaction(tenantId, runId, async (tx) => {
    const run = await tx.run.update({
      where: { id: runId },
      data: {
        ...(input.concurrency !== undefined
          ? { dispatchConcurrency: input.concurrency }
          : {}),
        ...(input.maxDelegationDepth !== undefined
          ? { delegationMaxDepth: input.maxDelegationDepth }
          : {}),
        ...(input.profiles !== undefined
          ? { dispatchProfiles: input.profiles }
          : {}),
        ...(input.policy !== undefined ? { dispatchPolicy: input.policy } : {}),
      },
    })
    return {
      concurrency: run.dispatchConcurrency,
      maxDelegationDepth: run.delegationMaxDepth,
      profiles: run.dispatchProfiles,
      policy: run.dispatchPolicy,
    }
  })
}

export async function supervisorLease(
  tenantId: string,
  runId: string,
  input: {
    parentExecutionId: string
    leaseId?: string
    leaseSeconds: number
    release: boolean
  },
  now: bigint
) {
  return withRunTransaction(tenantId, runId, async (tx) => {
    const run = await tx.run.findFirst({
      where: { tenantId, id: runId },
      select: {
        status: true,
        dispatchConcurrency: true,
        dispatchProfiles: true,
      },
    })
    if (!run || isTerminalRunStatus(run.status)) return null
    const existing = await tx.runDispatchSupervisor.findUnique({
      where: {
        runId_parentExecutionId: {
          runId,
          parentExecutionId: input.parentExecutionId,
        },
      },
    })
    const active = existing && existing.expiresAt > now
    if (active && existing.leaseId !== input.leaseId) return null
    if (input.release) {
      if (!active || input.leaseId !== existing.leaseId) return null
      await tx.runDispatchSupervisor.delete({
        where: {
          runId_parentExecutionId: {
            runId,
            parentExecutionId: input.parentExecutionId,
          },
        },
      })
      return {
        leaseId: input.leaseId,
        expiresAt: Number(now),
        concurrency: run.dispatchConcurrency,
        profiles: run.dispatchProfiles,
      }
    }
    const leaseId = active ? existing.leaseId : generateId('dispatchAttempt')
    const expires = now + BigInt(input.leaseSeconds)
    await tx.runDispatchSupervisor.upsert({
      where: {
        runId_parentExecutionId: {
          runId,
          parentExecutionId: input.parentExecutionId,
        },
      },
      create: {
        runId,
        tenantId,
        parentExecutionId: input.parentExecutionId,
        leaseId,
        expiresAt: expires,
      },
      update: { leaseId, expiresAt: expires },
    })
    return {
      leaseId,
      expiresAt: Number(expires),
      concurrency: run.dispatchConcurrency,
      profiles: run.dispatchProfiles,
    }
  })
}

export async function claim(
  tenantId: string,
  runId: string,
  input: DispatchClaim,
  now: bigint
) {
  return withRunTransaction(tenantId, runId, async (tx, owner) => {
    if (isTerminalRunStatus(owner.status)) return null
    const run = await tx.run.findFirst({
      where: { tenantId, id: runId },
      select: { dispatchConcurrency: true },
    })
    if (!run) return null
    const supervisor = await tx.runDispatchSupervisor.findUnique({
      where: {
        runId_parentExecutionId: {
          runId,
          parentExecutionId: input.parentExecutionId,
        },
      },
    })
    if (
      !supervisor ||
      supervisor.tenantId !== tenantId ||
      supervisor.leaseId !== input.supervisorLeaseId ||
      supervisor.expiresAt <= now
    )
      return null
    const items = await tx.runDispatchItem.findMany({
      where: { tenantId, runId },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    })
    for (const item of items) {
      if (
        item.state !== 'running' ||
        !item.leaseExpiresAt ||
        item.leaseExpiresAt > now ||
        !item.leaseId
      )
        continue
      const prior = await tx.runDispatchAttempt.findFirst({
        where: { tenantId, itemId: item.id, leaseId: item.leaseId },
      })
      const execution = prior?.executionId
        ? await tx.execution.findFirst({
            where: { tenantId, runId, id: prior.executionId },
          })
        : null
      if (
        execution &&
        ['queued', 'running'].includes(execution.status) &&
        execution.lastServerActivityAt &&
        execution.lastServerActivityAt > now - BigInt(input.leaseSeconds)
      ) {
        const renewed = now + BigInt(input.leaseSeconds)
        await tx.runDispatchItem.update({
          where: { id: item.id },
          data: { leaseExpiresAt: renewed, updatedAt: now },
        })
        await tx.runDispatchAttempt.updateMany({
          where: { tenantId, itemId: item.id, leaseId: item.leaseId },
          data: { heartbeatAt: now, leaseExpiresAt: renewed },
        })
        item.leaseExpiresAt = renewed
        continue
      }
      // A silent execution may still have a live process. Keep its slot until
      // server reconciliation establishes that it has ended.
      if (execution && ['queued', 'running'].includes(execution.status))
        continue
      const verificationCount = execution
        ? await tx.verification.count({
            where: { tenantId, runId, executionId: execution.id },
          })
        : 0
      await tx.runDispatchAttempt.updateMany({
        where: {
          tenantId,
          itemId: item.id,
          leaseId: item.leaseId,
          status: 'running',
        },
        data: {
          status: 'stalled',
          summary: 'Lease expired without recent server activity.',
          finishedAt: now,
          verificationCount,
        },
      })
      const policy = Array.isArray(item.policy) ? item.policy : []
      const state = item.attemptCount >= policy.length ? 'blocked' : 'queued'
      await tx.runDispatchItem.update({
        where: { id: item.id },
        data: {
          state,
          leaseId: null,
          leaseExpiresAt: null,
          previousSummary: 'Lease expired without recent server activity.',
          updatedAt: now,
        },
      })
      item.state = state
      item.leaseId = null
      item.leaseExpiresAt = null
    }
    if (
      items.filter((item) => item.state === 'running').length >=
      run.dispatchConcurrency
    )
      return null
    const byId = new Map(items.map((item) => [item.id, item]))
    for (const item of items) {
      if (
        item.state !== 'queued' ||
        item.parentExecutionId !== input.parentExecutionId
      )
        continue
      const dependencies = Array.isArray(item.dependsOn)
        ? item.dependsOn.filter((id): id is string => typeof id === 'string')
        : []
      if (
        dependencies.some(
          (id) => !byId.has(id) || byId.get(id)?.state === 'blocked'
        )
      ) {
        await tx.runDispatchItem.update({
          where: { id: item.id },
          data: {
            state: 'blocked',
            previousSummary: 'A dependency is blocked or missing.',
            updatedAt: now,
          },
        })
        item.state = 'blocked'
        continue
      }
      if (dependencies.some((id) => byId.get(id)?.state !== 'completed'))
        continue
      // A lost lease does not prove that its process stopped. Wait for the
      // execution to end before starting another worker on the same task.
      const activeExecution = await tx.execution.findFirst({
        where: {
          tenantId,
          runId,
          parentExecutionId: item.parentExecutionId,
          taskId: item.taskId,
          status: { in: ['queued', 'running'] },
        },
        select: { id: true },
      })
      if (activeExecution) continue
      const policy = Array.isArray(item.policy) ? item.policy : []
      const profile = policy[item.attemptCount]
      const spec = item.spec
      if (
        !profile ||
        typeof profile !== 'object' ||
        Array.isArray(profile) ||
        typeof spec !== 'object' ||
        !spec ||
        Array.isArray(spec) ||
        typeof spec.harness !== 'string'
      ) {
        await tx.runDispatchItem.update({
          where: { id: item.id },
          data: {
            state: 'blocked',
            previousSummary: 'Dispatch policy is exhausted or invalid.',
            updatedAt: now,
          },
        })
        continue
      }
      const leaseId = generateId('dispatchAttempt')
      const expires = now + BigInt(input.leaseSeconds)
      const attempt = await tx.runDispatchAttempt.create({
        data: {
          id: leaseId,
          tenantId,
          itemId: item.id,
          attemptNumber: item.attemptCount + 1,
          leaseId,
          harness: spec.harness,
          modelProfile:
            typeof profile.modelProfile === 'string'
              ? profile.modelProfile
              : null,
          effort: typeof profile.effort === 'string' ? profile.effort : null,
          worktree: typeof spec.worktree === 'string' ? spec.worktree : null,
          startedAt: now,
          heartbeatAt: now,
          leaseExpiresAt: expires,
        },
      })
      const updated = await tx.runDispatchItem.update({
        where: { id: item.id },
        data: {
          state: 'running',
          attemptCount: { increment: 1 },
          leaseId,
          leaseExpiresAt: expires,
          updatedAt: now,
        },
      })
      return { item: updated, attempt }
    }
    return null
  })
}

export async function heartbeat(
  tenantId: string,
  runId: string,
  itemId: string,
  input: DispatchLease,
  now: bigint
) {
  return withRunTransaction(tenantId, runId, async (tx) => {
    const item = await tx.runDispatchItem.findFirst({
      where: {
        id: itemId,
        tenantId,
        runId,
        parentExecutionId: input.parentExecutionId,
        state: 'running',
        leaseId: input.leaseId,
        leaseExpiresAt: { gt: now },
      },
    })
    if (!item) return false
    const attempt = await tx.runDispatchAttempt.findFirst({
      where: { tenantId, itemId, leaseId: input.leaseId, status: 'running' },
    })
    if (
      !attempt ||
      (attempt.executionId &&
        input.executionId &&
        attempt.executionId !== input.executionId) ||
      (attempt.baseRevision &&
        input.baseRevision &&
        attempt.baseRevision !== input.baseRevision) ||
      (input.harness &&
        attempt.harness !== 'auto' &&
        attempt.harness !== input.harness)
    )
      return false
    if (
      input.briefId &&
      !(await tx.brief.findFirst({
        where: { tenantId, runId, id: input.briefId },
      }))
    )
      return false
    if (input.executionId) {
      const execution = await tx.execution.findFirst({
        where: {
          id: input.executionId,
          tenantId,
          runId,
          parentExecutionId: input.parentExecutionId,
          taskId: item.taskId,
        },
      })
      if (!execution) return false
    }
    const expires = now + BigInt(input.leaseSeconds)
    await tx.runDispatchItem.update({
      where: { id: item.id },
      data: {
        leaseExpiresAt: expires,
        updatedAt: now,
        ...(input.briefId ? { briefId: input.briefId } : {}),
      },
    })
    await tx.runDispatchAttempt.updateMany({
      where: { tenantId, itemId, leaseId: input.leaseId, status: 'running' },
      data: {
        heartbeatAt: now,
        leaseExpiresAt: expires,
        ...(input.executionId ? { executionId: input.executionId } : {}),
        ...(input.workerPid ? { workerPid: input.workerPid } : {}),
        ...(input.workerHost ? { workerHost: input.workerHost } : {}),
        ...(input.harness ? { harness: input.harness } : {}),
        ...(input.modelIdentifier
          ? { modelIdentifier: input.modelIdentifier }
          : {}),
        ...(input.baseRevision ? { baseRevision: input.baseRevision } : {}),
      },
    })
    return true
  })
}

export async function finish(
  tenantId: string,
  runId: string,
  itemId: string,
  input: DispatchFinish,
  now: bigint
) {
  return withRunTransaction(tenantId, runId, async (tx) => {
    const item = await tx.runDispatchItem.findFirst({
      where: {
        id: itemId,
        tenantId,
        runId,
        parentExecutionId: input.parentExecutionId,
        state: 'running',
        leaseId: input.leaseId,
        leaseExpiresAt: { gt: now },
      },
    })
    if (!item) return null
    const attempt = await tx.runDispatchAttempt.findFirst({
      where: { tenantId, itemId, leaseId: input.leaseId, status: 'running' },
    })
    if (!attempt) return null
    const executionId = attempt.executionId ?? input.executionId
    const execution = executionId
      ? await tx.execution.findFirst({
          where: {
            id: executionId,
            tenantId,
            runId,
            parentExecutionId: input.parentExecutionId,
            taskId: item.taskId,
          },
        })
      : null
    if (executionId && !execution) return null
    if (execution && ['queued', 'running'].includes(execution.status))
      return null
    const report = execution
      ? await tx.executionReport.findFirst({
          where: { tenantId, executionId: execution.id },
          orderBy: [{ sequence: 'desc' }, { id: 'desc' }],
        })
      : null
    const verificationCount = execution
      ? await tx.verification.count({
          where: { tenantId, runId, executionId: execution.id },
        })
      : 0
    const completed =
      input.processResult === 'exited' &&
      execution?.status === 'completed' &&
      report?.status === 'final' &&
      report.result === 'completed'
    const runtime = execution?.runtimeConfiguration
    const changedPaths =
      runtime && typeof runtime === 'object' && !Array.isArray(runtime)
        ? runtime.changedPaths
        : undefined
    const possibleEarlyFailure =
      execution &&
      execution.sessionStage === 'blocked' &&
      report?.result === 'partial' &&
      now - attempt.startedAt <= 60n &&
      Array.isArray(changedPaths) &&
      changedPaths.length === 0 &&
      verificationCount === 0 &&
      attempt.baseRevision &&
      input.resultRevision === attempt.baseRevision
    const completedTasks =
      possibleEarlyFailure && execution
        ? (await tx.runTask.count({
            where: {
              tenantId,
              assignedExecutionId: execution.id,
              status: 'completed',
            },
          })) +
          (await tx.runTaskAttempt.count({
            where: {
              tenantId,
              runId,
              executionId: execution.id,
              status: 'completed',
            },
          }))
        : 0
    const earlyFailure = !!possibleEarlyFailure && completedTasks === 0
    const status = completed
      ? 'completed'
      : input.processResult === 'canceled'
        ? 'canceled'
        : input.processResult === 'stalled'
          ? 'stalled'
          : earlyFailure
            ? 'failed'
            : report?.result === 'partial' || report?.status === 'partial'
              ? 'partial'
              : 'failed'
    const summary =
      report?.summary ||
      (earlyFailure ? report?.bodyMarkdown.slice(0, 2000) : null) ||
      input.summary ||
      (report
        ? `Report result: ${report.result ?? report.status}`
        : 'Worker exited without a final report.')
    const policy = Array.isArray(item.policy) ? item.policy : []
    const state = completed
      ? 'completed'
      : item.attemptCount >= policy.length
        ? 'blocked'
        : 'queued'
    await tx.runDispatchAttempt.update({
      where: { id: attempt.id },
      data: {
        status,
        executionId: execution?.id ?? null,
        summary,
        finishedAt: now,
        verificationCount,
        ...(input.resultRevision
          ? { resultRevision: input.resultRevision }
          : {}),
      },
    })
    await tx.runDispatchItem.update({
      where: { id: item.id },
      data: {
        state,
        leaseId: null,
        leaseExpiresAt: null,
        previousSummary: summary,
        updatedAt: now,
      },
    })
    return { state, status, summary }
  })
}
