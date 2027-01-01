import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    run: { findFirst: vi.fn() },
    $queryRaw: vi.fn(),
    execution: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateManyAndReturn: vi.fn(),
    },
    issueClaim: { updateMany: vi.fn(async () => ({ count: 1 })) },
    delegationToken: { updateMany: vi.fn(async () => ({ count: 1 })) },
    executionRuntimeBinding: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    deliveryEvent: { findFirst: vi.fn(), create: vi.fn() },
    daemonCommand: { updateMany: vi.fn() },
    executionReport: { findFirst: vi.fn(), update: vi.fn() },
    executionLaunchProvenance: { updateMany: vi.fn(), upsert: vi.fn() },
    runDispatchItem: { findMany: vi.fn(), updateMany: vi.fn() },
    runDispatchAttempt: { updateMany: vi.fn() },
    runTask: { updateMany: vi.fn(async () => ({ count: 0 })) },
    runTaskAttempt: { updateMany: vi.fn() },
    delegationAccessRequest: {
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
  }
  return {
    tx,
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
      $queryRaw: vi.fn(),
    },
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../execution-requests/execution-request.service.js', () => ({
  cancelLaunchesOfEndedSessions: async () => [],
}))

import {
  bindExecutionRuntime,
  restartExecutionRuntime,
  reconcileExpiredDelegateCommands,
  updateProcessRuntime,
} from '../delivery.repository.js'

describe('updateProcessRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({ issueId: 'iss_1' })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
    mocks.tx.runDispatchItem.findMany.mockResolvedValue([])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
  })

  it.each([
    ['queued', 'interrupted'],
    ['running', 'failed'],
  ])('persists startup failure reason and timeline event for %s execution', async (status, endedStatus) => {
    mocks.tx.run.findFirst.mockResolvedValue({ id: 'run_1', issueId: 'iss_1', projectId: 'proj_1' })
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_1', status, runtimeBinding: { runtimeStatus: 'starting' },
    })
    const terminationReason = 'command-not-accepted: powerhouse did not accept the launch command within 90s'
    const update = {
      tenantId: 'ten_1', runId: 'run_1', executionId: 'agex_1',
      runtimeStatus: 'startup_failed', terminationReason, updatedAt: 200n,
    }
    expect(await updateProcessRuntime(update)).toEqual({ kind: 'updated', runtimeStatus: 'startup_failed' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: { executionId: 'agex_1' },
      data: expect.objectContaining({ runtimeStatus: 'startup_failed', terminationReason }),
    })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_1' },
      data: expect.objectContaining({ status: endedStatus, terminationReason, finishedAt: 200n }),
    })
    expect(mocks.tx.deliveryEvent.create).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({ executionId: 'agex_1', eventType: `execution.${endedStatus}`, metadata: { runtimeStatus: 'startup_failed', terminationReason } }),
    })
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_1', status: endedStatus, runtimeBinding: { runtimeStatus: 'startup_failed' },
    })
    expect(await updateProcessRuntime(update)).toEqual({ kind: 'unchanged' })
    expect(mocks.tx.deliveryEvent.create).toHaveBeenCalledOnce()
  })

  it.each([1, 0])('reconciles an unaccepted remote command only if expiration wins (%s)', async (count) => {
    mocks.prisma.$queryRaw.mockResolvedValueOnce([{
      id: 'dcmd_1', executionId: 'agex_1', runId: 'run_1', machineLabel: 'powerhouse', waited: 300n,
    }])
    mocks.tx.run.findFirst.mockResolvedValue({ id: 'run_1', issueId: 'iss_1', projectId: 'proj_1' })
    mocks.tx.execution.findFirst.mockResolvedValue({ id: 'agex_1', status: 'queued', runtimeBinding: null })
    mocks.tx.daemonCommand.updateMany.mockResolvedValueOnce({ count })
    expect(await reconcileExpiredDelegateCommands('ten_1', 500n)).toEqual(count ? ['agex_1'] : [])
    if (count) {
      expect(mocks.tx.execution.update).toHaveBeenCalledWith({
        where: { id: 'agex_1' },
        data: expect.objectContaining({ terminationReason: 'command-not-accepted: powerhouse did not accept launch command dcmd_1 within 300s' }),
      })
      expect(mocks.tx.deliveryEvent.create).toHaveBeenCalledOnce()
    } else {
      expect(mocks.tx.execution.update).not.toHaveBeenCalled()
      expect(mocks.tx.deliveryEvent.create).not.toHaveBeenCalled()
    }
  })

  describe('late exits', () => {
    const command = {
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      runtimeStatus: 'exited',
      exitCode: 0,
      exitedAt: 175n,
      updatedAt: 230n,
    }
    function prior(
      status: string,
      runtimeStatus: string | null,
      exitCode: number | null = null
    ) {
      mocks.tx.execution.findFirst.mockResolvedValue({
        id: 'agex_1',
        status,
        exitCode,
        finishedAt: 200n,
        terminationReason: 'server verdict',
        runtimeBinding:
          runtimeStatus === null
            ? null
            : {
                runtimeStatus,
                exitCode,
                runtimeUpdatedAt: 200n,
                terminationReason: 'runtime verdict',
              },
      })
    }

    beforeEach(() => {
      mocks.tx.run.findFirst.mockResolvedValue({
        id: 'run_1',
        issueId: 'iss_1',
        projectId: 'proj_1',
      })
      mocks.tx.deliveryEvent.findFirst.mockResolvedValue(null)
      mocks.tx.executionReport.findFirst.mockReset().mockResolvedValue(null)
    })

    it.each([
      ['interrupted', 'lost', 0, 'completed'],
      ['failed', 'startup_failed', -1, 'failed'],
      ['interrupted', null, 3, 'failed'],
    ])(
      'corrects %s / %s with real exit code %s',
      async (status, runtimeStatus, exitCode, next) => {
        prior(status, runtimeStatus)
        mocks.tx.executionReport.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({
            id: 'report',
            bodyMarkdown: '# Original report',
          })
        expect(await updateProcessRuntime({ ...command, exitCode })).toEqual({
          kind: 'late-exit',
        })
        const args = {
          data: expect.objectContaining({
            runtimeStatus: 'exited',
            runtimeUpdatedAt: 175n,
            exitCode,
          }),
        }
        if (runtimeStatus === null) {
          expect(mocks.tx.executionRuntimeBinding.create).toHaveBeenCalledWith(
            args
          )
        } else {
          expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
            ...args,
            where: { executionId: 'agex_1' },
          })
        }
        expect(mocks.tx.execution.update).toHaveBeenCalledWith({
          where: { id: 'agex_1' },
          data: {
            status: next,
            ...(exitCode === 0 ? { sessionOutcome: 'handed_off' } : {}),
            exitCode,
            finishedAt: 175n,
            terminationReason: null,
            updatedAt: 230n,
          },
        })
        expect(mocks.tx.deliveryEvent.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            eventType: 'execution.corrected-by-late-exit-fact',
            occurredAt: 230n,
            metadata: expect.objectContaining({
              previousStatus: status,
              previousTerminationReason: 'server verdict',
              previousFinishedAt: 200,
              exitCode,
              exitedAt: 175,
              evidenceProvenance: 'process',
            }),
          }),
        })
        expect(mocks.tx.executionReport.update).toHaveBeenCalledWith({
          where: { id: 'report' },
          data: {
            bodyMarkdown: expect.stringContaining(
              `exited with code ${exitCode} at 1970-01-01T00:02:55.000Z`
            ),
            updatedAt: 230n,
          },
        })
      }
    )

    it.each([
      [{ runtimeStatus: 'running' }, 'lost'],
      [{ heartbeat: true as const }, 'startup_failed'],
      [{ runtimeStatus: 'running' }, null],
      [{ runtimeStatus: 'running' }, 'running'],
      [{ runtimeStatus: 'exited', exitCode: 0 }, 'lost'],
    ])(
      'rejects non-exits and incomplete late facts (%j from %s)',
      async (input, state) => {
        prior('interrupted', state)
        expect(
          await updateProcessRuntime({
            tenantId: 'ten_1',
            runId: 'run_1',
            executionId: 'agex_1',
            updatedAt: 230n,
            ...input,
          })
        ).toEqual({
          kind: 'terminal',
          currentStatus: state === 'running' ? 'interrupted' : (state ?? 'interrupted'),
        })
        expect(mocks.tx.execution.update).not.toHaveBeenCalled()
        expect(mocks.tx.deliveryEvent.create).not.toHaveBeenCalled()
      }
    )

    it('ignores the same real exit code without rewriting time and rejects a different code', async () => {
      prior('completed', 'exited', 0)
      expect(await updateProcessRuntime(command)).toEqual({ kind: 'unchanged' })
      expect(await updateProcessRuntime({ ...command, exitCode: 1 })).toEqual({
        kind: 'terminal',
        currentStatus: 'exited',
      })
      expect(mocks.tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
      expect(mocks.tx.execution.update).not.toHaveBeenCalled()
      expect(mocks.tx.deliveryEvent.create).not.toHaveBeenCalled()
    })

    it('does not replace a real exit already recorded by an execution-end caller', async () => {
      prior('failed', 'running', 3)
      expect(await updateProcessRuntime({ ...command, exitCode: 3 })).toEqual({
        kind: 'unchanged',
      })
      expect(await updateProcessRuntime(command)).toEqual({
        kind: 'terminal', currentStatus: 'failed',
      })
      expect(mocks.tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
    })

    it('retains a user cancellation and its time, storing only the late process fact', async () => {
      prior('canceled', 'lost')
      expect(await updateProcessRuntime(command)).toEqual({ kind: 'late-exit' })
      expect(mocks.tx.execution.update).toHaveBeenCalledWith({
        where: { id: 'agex_1' },
        data: { exitCode: 0, updatedAt: 230n },
      })
      expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
        where: { executionId: 'agex_1' },
        data: { exitCode: 0 },
      })
      expect(mocks.tx.deliveryEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'execution.late-exit-recorded',
          metadata: expect.objectContaining({
            status: 'canceled',
            exitCode: 0,
            exitedAt: 175,
          }),
        }),
      })
      expect(mocks.tx.executionReport.findFirst).not.toHaveBeenCalled()
      mocks.tx.deliveryEvent.findFirst.mockResolvedValue({
        metadata: { exitCode: 0 },
      })
      expect(await updateProcessRuntime(command)).toEqual({ kind: 'unchanged' })
      expect(await updateProcessRuntime({ ...command, exitCode: 7 })).toEqual({
        kind: 'terminal',
        currentStatus: 'lost',
      })
      expect(mocks.tx.execution.update).toHaveBeenCalledTimes(1)
      expect(mocks.tx.deliveryEvent.create).toHaveBeenCalledTimes(1)
    })

    it('leaves a final worker-authored report and its execution verdict intact', async () => {
      prior('failed', 'lost')
      mocks.tx.executionReport.findFirst.mockResolvedValueOnce({ id: 'real' })
      expect(await updateProcessRuntime(command)).toEqual({ kind: 'late-exit' })
      expect(mocks.tx.execution.update).toHaveBeenCalledWith({
        where: { id: 'agex_1' },
        data: { exitCode: 0, updatedAt: 230n },
      })
      expect(mocks.tx.executionReport.update).not.toHaveBeenCalled()
    })

  it('fences a late exit from an earlier Rex attempt', async () => {
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_1',
      status: 'running',
      runtimeBinding: { runtimeStatus: 'running', attemptNumber: 2 },
    })
    expect(
      await updateProcessRuntime({
        tenantId: 'ten_1',
        runId: 'run_1',
        executionId: 'agex_1',
        runtimeStatus: 'exited',
        exitCode: 0,
        exitedAt: 175n,
        metadata: { rexAttempt: 1 },
        updatedAt: 230n,
      })
    ).toEqual({ kind: 'late-exit' })
    expect(mocks.tx.execution.update).not.toHaveBeenCalled()
    expect(mocks.tx.deliveryEvent.create).not.toHaveBeenCalled()
  })
  })

  const recordedLaunch = {
    source: 'offline-replay' as const,
    harness: 'codex-cli',
    model: 'selected-model',
    effort: 'high',
    account: 'codex2',
    attribution: {
      modelProviderKey: null,
      gatewayProviderKey: null,
      harnessKey: 'codex-cli',
      harnessVersion: null,
      controllerHarnessKey: null,
      routeKey: null,
      modelKey: null,
      rawModelIdentifier: 'selected-model',
      reasoningEffort: null,
      rawReasoningEffort: 'high',
      reasoningCanonical: 'high',
      canonicalModelKey: 'canonical-model',
      modelFamily: null,
      modelDeveloperOrgKey: null,
      harnessOrgKey: null,
      runtimeConfiguration: {} as ReturnType<
        typeof import('@876/projects/ai-execution-runtime').buildExecutionConfiguration
      >,
    },
  }

  it('records effective attribution and account on a daemon-owned execution in one transaction', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_1',
      status: 'queued',
      runtimeBinding: null,
      launchProvenance: null,
      briefId: 'brf_1',
      taskId: 'task_1',
    })
    expect(
      await updateProcessRuntime({
        tenantId: 'ten_1',
        runId: 'run_1',
        executionId: 'agex_1',
        runtimeStatus: 'running',
        recordedLaunch,
        updatedAt: 200n,
      })
    ).toEqual({ kind: 'updated', runtimeStatus: 'running' })
    expect(mocks.tx.executionLaunchProvenance.upsert).toHaveBeenCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
      create: expect.objectContaining({
        tenantId: 'ten_1',
        executionId: 'agex_1',
        launchSource: 'offline-replay',
        briefId: 'brf_1',
        taskId: 'task_1',
        resolvedAccount: 'codex2',
        resolvedModel: 'canonical-model',
        resolvedEffort: 'high',
      }),
      update: expect.objectContaining({ resolvedAccount: 'codex2' }),
    })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_1' },
      data: expect.objectContaining({
        canonicalModelKey: 'canonical-model',
        reasoningCanonical: 'high',
      }),
    })
    expect(mocks.tx.executionRuntimeBinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reasoningEffort: 'high',
        model: 'selected-model',
        harness: 'codex-cli',
      }),
    })
  })

  it('cannot override a launch already recorded by a different source', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_1',
      status: 'running',
      runtimeBinding: { runtimeStatus: 'running' },
      launchProvenance: { launchSource: 'run-attach' },
    })
    expect(
      await updateProcessRuntime({
        tenantId: 'ten_1',
        runId: 'run_1',
        executionId: 'agex_1',
        runtimeStatus: 'running',
        recordedLaunch,
        updatedAt: 200n,
      })
    ).toEqual({ kind: 'launch-conflict' })
    expect(mocks.tx.executionLaunchProvenance.upsert).not.toHaveBeenCalled()
    expect(mocks.tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
  })

  it('ends a launch cancelled while queued and releases its scope claim', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_queued',
      status: 'queued',
      startedAt: null,
      runtimeBinding: null,
    })

    const result = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_queued',
      runtimeStatus: 'cancelled',
      terminationReason: 'canceled: cancelled by orchestrator',
      updatedAt: 200n,
    })

    expect(result).toEqual({ kind: 'updated', runtimeStatus: 'cancelled' })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_queued' },
      data: {
        status: 'canceled',
        sessionOutcome: 'canceled',
        terminationReason: 'canceled: cancelled by orchestrator',
        finishedAt: 200n,
        updatedAt: 200n,
      },
    })
    expect(mocks.tx.issueClaim.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        tenantId: 'ten_1',
        executionId: { in: ['agex_queued'] },
        releasedAt: null,
      },
      data: { releasedAt: 200n, releaseReason: 'ended', updatedAt: 200n },
    })
  })

  it.each(['running', 'canceled'])('records Rex cancellation for a %s Execution', async (status) => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_rex',
      status,
      runtimeBinding: { provider: 'rex', runtimeStatus: 'running' },
    })

    const result = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_rex',
      provider: 'rex',
      runtimeStatus: 'exited',
      terminationReason: 'cancelled',
      exitedAt: 200n,
      metadata: { cancelReason: 'stop' },
      updatedAt: 200n,
    })

    expect(result).toEqual({ kind: 'updated', runtimeStatus: 'exited' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: { executionId: 'agex_rex' },
      data: expect.objectContaining({ runtimeStatus: 'exited', terminationReason: 'cancelled' }),
    })
    if (status === 'running') {
      expect(mocks.tx.execution.update).toHaveBeenCalledWith({
        where: { id: 'agex_rex' },
        data: expect.objectContaining({ status: 'canceled', sessionOutcome: 'canceled' }),
      })
      expect(mocks.tx.issueClaim.updateMany).toHaveBeenCalledOnce()
    } else {
      expect(mocks.tx.execution.update).not.toHaveBeenCalled()
    }
  })

  it('ends a Rex Execution at its runtime limit and revokes its delegation tokens', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_rex',
      status: 'running',
      runtimeBinding: { provider: 'rex', runtimeStatus: 'running' },
    })
    expect(await updateProcessRuntime({
      tenantId: 'ten_1', runId: 'run_1', executionId: 'agex_rex',
      provider: 'rex', runtimeStatus: 'exited', terminationReason: 'max-runtime',
      exitedAt: 200n, updatedAt: 200n,
    })).toEqual({ kind: 'updated', runtimeStatus: 'exited' })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_rex' },
      data: expect.objectContaining({
        status: 'failed', sessionOutcome: 'failed', terminationReason: 'max-runtime',
      }),
    })
    expect(mocks.tx.delegationToken.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', executionId: 'agex_rex', revokedAt: null },
      data: { revokedAt: 200n },
    })
    expect(mocks.tx.issueClaim.updateMany).toHaveBeenCalledOnce()
  })

  it('persists provider, authority, harness, threadRef, and runRef on creation and preserves projects authority', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_1',
      status: 'running',
      startedAt: 100n,
      runtimeBinding: null,
    })

    const created = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      provider: 't3',
      authority: 'external',
      harness: 'codex',
      threadRef: 'thr_1',
      runRef: 'turn_1',
      machineId: 'mach_1',
      updatedAt: 200n,
    })
    expect(created).toEqual({ kind: 'updated', runtimeStatus: 'pending' })
    expect(mocks.tx.executionRuntimeBinding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        executionId: 'agex_1',
        provider: 't3',
        authority: 'external',
        harness: 'codex',
        threadRef: 'thr_1',
        runRef: 'turn_1',
        machineId: 'mach_1',
      }),
    })

    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_2',
      status: 'running',
      startedAt: 100n,
      runtimeBinding: {
        executionId: 'agex_2',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 150n,
        runtimeUpdatedAt: 150n,
        metadata: null,
      },
    })

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_2',
      provider: 't3',
      authority: 'observed',
      threadRef: 'thr_2',
      updatedAt: 210n,
    })
    const updateData =
      mocks.tx.executionRuntimeBinding.update.mock.calls[0]![0].data
    expect(updateData).toMatchObject({ provider: 't3', threadRef: 'thr_2' })
    expect(updateData).not.toHaveProperty('authority')
  })

  it('coalesces a repeated heartbeat while preserving runtime changes', async () => {
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_running',
      status: 'running',
      runtimeBinding: {
        executionId: 'agex_running',
        runtimeStatus: 'running',
        heartbeatAt: 200n,
        runtimeUpdatedAt: 100n,
      },
    })
    const heartbeat = {
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_running',
      heartbeat: true as const,
      updatedAt: 205n,
    }
    expect(await updateProcessRuntime(heartbeat)).toEqual({
      kind: 'updated',
      runtimeStatus: 'running',
    })
    expect(mocks.tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
    await updateProcessRuntime({ ...heartbeat, metadata: { changed: true } })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledOnce()
  })

  it('allows metadata.t3Stopped updates on exited bindings while still rejecting exited heartbeats', async () => {
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_exited',
      status: 'completed',
      startedAt: 100n,
      runtimeBinding: {
        executionId: 'agex_exited',
        authority: 'external',
        runtimeStatus: 'exited',
        heartbeatAt: 150n,
        runtimeUpdatedAt: 180n,
        metadata: { environmentUrl: 'https://t3.example.test' },
      },
    })

    const stopped = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_exited',
      metadata: { t3Stopped: true },
      updatedAt: 220n,
    })
    expect(stopped).toEqual({ kind: 'updated', runtimeStatus: 'exited' })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: { executionId: 'agex_exited' },
      data: {
        metadata: {
          environmentUrl: 'https://t3.example.test',
          t3Stopped: true,
        },
      },
    })

    const heartbeatRejected = await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_exited',
      heartbeat: true,
      metadata: { t3Stopped: true },
      updatedAt: 230n,
    })
    expect(heartbeatRejected).toEqual({
      kind: 'terminal',
      currentStatus: 'exited',
    })
  })
  it('records the harness on an Execution that launched without one, and never overwrites it', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_p',
      status: 'running',
      startedAt: 100n,
      harnessKey: null,
      runtimeBinding: null,
    })
    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_p',
      harness: 'antigravity',
      updatedAt: 300n,
    })
    expect(mocks.tx.execution.update).toHaveBeenCalledWith({
      where: { id: 'agex_p' },
      data: { harnessKey: 'antigravity', updatedAt: 300n },
    })

    mocks.tx.execution.update.mockClear()
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_q',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'claude-code',
      runtimeBinding: null,
    })
    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_q',
      harness: 'antigravity',
      updatedAt: 310n,
    })
    expect(mocks.tx.execution.update).not.toHaveBeenCalled()
  })

  it('renews active and recovering RunDispatchItem leases on runtime heartbeats and not on terminal exits', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_live',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_live',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 200n,
        runtimeUpdatedAt: 200n,
        metadata: null,
      },
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_1' },
    ])

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_live',
      heartbeat: true,
      updatedAt: 500n,
    })

    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_1'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: 1100n,
        updatedAt: 500n,
      },
    })
    expect(mocks.tx.runDispatchAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        itemId: { in: ['rdi_1'] },
        finishedAt: null,
      },
      data: { heartbeatAt: 500n, leaseExpiresAt: 1100n },
    })

    mocks.tx.runDispatchItem.findMany.mockClear()
    mocks.tx.runDispatchItem.updateMany.mockClear()
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_live',
      status: 'running',
      startedAt: 100n,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_live',
        authority: 'projects',
        runtimeStatus: 'running',
        heartbeatAt: 500n,
        runtimeUpdatedAt: 500n,
        metadata: null,
      },
    })

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_live',
      runtimeStatus: 'exited',
      updatedAt: 600n,
    })

    expect(mocks.tx.runDispatchItem.findMany).not.toHaveBeenCalled()
    expect(mocks.tx.runDispatchItem.updateMany).not.toHaveBeenCalled()
  })

  it('promotes queued or reserved RunDispatchItem rows to starting and running when runtime starts', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_queued',
      status: 'queued',
      startedAt: null,
      harnessKey: 'codex',
      runtimeBinding: null,
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_queued' },
    ])

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_queued',
      runtimeStatus: 'starting',
      pid: 4321,
      updatedAt: 700n,
    })

    expect(mocks.tx.runDispatchItem.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        taskId: 'agex_queued',
        state: { in: ['requested', 'queued', 'blocked', 'reserved'] },
      },
      select: { id: true },
    })
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_queued'] } },
      data: {
        state: 'starting',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: 1300n,
        updatedAt: 700n,
      },
    })
    expect(mocks.tx.runDispatchAttempt.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        itemId: { in: ['rdi_queued'] },
        finishedAt: null,
      },
      data: { heartbeatAt: 700n, leaseExpiresAt: 1300n, workerPid: 4321 },
    })

    mocks.tx.runDispatchItem.findMany.mockClear()
    mocks.tx.runDispatchItem.updateMany.mockClear()
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_queued',
      status: 'queued',
      startedAt: null,
      harnessKey: 'codex',
      runtimeBinding: {
        executionId: 'agex_queued',
        authority: 'projects',
        runtimeStatus: 'starting',
        heartbeatAt: 700n,
        runtimeUpdatedAt: 700n,
        metadata: null,
      },
    })
    mocks.tx.runDispatchItem.findMany.mockResolvedValueOnce([
      { id: 'rdi_queued' },
    ])

    await updateProcessRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_queued',
      runtimeStatus: 'running',
      updatedAt: 720n,
    })

    expect(mocks.tx.runDispatchItem.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        taskId: 'agex_queued',
        state: { notIn: ['completed', 'failed', 'cancelled', 'expired'] },
      },
      select: { id: true },
    })
    expect(mocks.tx.runDispatchItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['rdi_queued'] } },
      data: {
        state: 'running',
        reasonCode: null,
        reasonDetail: null,
        leaseExpiresAt: 1320n,
        updatedAt: 720n,
      },
    })
  })
})

describe('restartExecutionRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({ issueId: 'iss_1' })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
    mocks.tx.execution.findFirst.mockResolvedValue({
      id: 'agex_1',
      runId: 'run_1',
      status: 'interrupted',
      accepted: false,
      sessionOutcome: null,
      finishedAt: 200n,
      startedAt: 100n,
      runtimeBinding: {
        executionId: 'agex_1',
        attemptNumber: 1,
        runtimeStatus: 'lost',
      },
      run: { projectId: 'proj_1', issueId: 'iss_1' },
    })
    mocks.tx.execution.updateManyAndReturn.mockResolvedValue([{ id: 'agex_1' }])
  })

  it('records attempt 2, and fences the prior binding', async () => {
    expect(
      await restartExecutionRuntime({
        tenantId: 'ten_1',
        runId: 'run_1',
        executionId: 'agex_1',
        reason: 'Rex server restarted',
        updatedAt: 300n,
      })
    ).toEqual({
      kind: 'restarted',
      attemptNumber: 2,
      previousRuntimeBindingId: 'agex_1:1',
    })
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
      data: expect.objectContaining({
        attemptNumber: 2,
        previousRuntimeBindingId: 'agex_1:1',
        restartReason: 'Rex server restarted',
        runtimeStatus: 'pending',
      }),
    })
  })

  it('refuses a running Execution without writing', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_1',
      runId: 'run_1',
      status: 'running',
      runtimeBinding: { runtimeStatus: 'running', attemptNumber: 1 },
      run: { projectId: 'proj_1', issueId: 'iss_1' },
    })
    expect(
      await restartExecutionRuntime({
        tenantId: 'ten_1',
        runId: 'run_1',
        executionId: 'agex_1',
        reason: 'manual',
        updatedAt: 300n,
      })
    ).toEqual({ kind: 'running', currentStatus: 'running' })
    expect(mocks.tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
    expect(mocks.tx.execution.updateManyAndReturn).not.toHaveBeenCalled()
  })

  it('refuses a successfully completed Execution without writing', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({
      id: 'agex_1',
      runId: 'run_1',
      status: 'completed',
      accepted: false,
      sessionOutcome: 'completed',
      finishedAt: 200n,
      runtimeBinding: { runtimeStatus: 'exited', attemptNumber: 1 },
      run: { projectId: 'proj_1', issueId: 'iss_1' },
    })
    expect(
      await restartExecutionRuntime({
        tenantId: 'ten_1',
        runId: 'run_1',
        executionId: 'agex_1',
        reason: 'manual',
        updatedAt: 300n,
      })
    ).toEqual({ kind: 'successful', executionStatus: 'completed' })
    expect(mocks.tx.executionRuntimeBinding.update).not.toHaveBeenCalled()
    expect(mocks.tx.execution.updateManyAndReturn).not.toHaveBeenCalled()
  })
})

describe('bindExecutionRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tx.run.findFirst.mockResolvedValue({ issueId: 'iss_1' })
    mocks.tx.$queryRaw.mockResolvedValue([{ id: 'iss_1' }])
    mocks.tx.runDispatchItem.findMany.mockResolvedValue([])
    mocks.tx.runDispatchItem.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.runDispatchAttempt.updateMany.mockResolvedValue({ count: 0 })
  })

  const baseBinding = {
    provider: 't3',
    authority: 'external' as const,
    taskRef: 'task_1',
    threadRef: 'thr_1',
    runRef: null,
    nodeRef: null,
    harness: 'codex',
    model: 'gpt-5',
    reasoningEffort: 'medium',
    accessMode: 'standard',
    metadata: null,
  }

  it('scopes runtime binding reads, updates and launch provenance writes by tenantId and tolerates non-null accountRef on retry', async () => {
    mocks.tx.execution.findFirst.mockResolvedValueOnce({ id: 'agex_1' })
    mocks.tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce(null)

    const created = await bindExecutionRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      parentExecutionId: 'agex_parent',
      binding: baseBinding,
    })
    expect(created).toBe('bound')
    expect(mocks.tx.executionRuntimeBinding.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
    })
    expect(
      mocks.tx.executionLaunchProvenance.updateMany
    ).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', executionId: 'agex_1' },
      data: {
        resolvedHarness: 'codex',
        resolvedModel: 'gpt-5',
        resolvedEffort: 'medium',
        resolvedAccess: 'standard',
      },
    })

    mocks.tx.execution.findFirst.mockResolvedValueOnce({ id: 'agex_1' })
    mocks.tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce({
      executionId: 'agex_1',
      tenantId: 'ten_1',
      ...baseBinding,
      accountRef: 'acct_hash_1',
      runtimeStatus: 'running',
      runtimeUpdatedAt: 100n,
      exitCode: null,
      terminationReason: null,
      pid: null,
      pidStartTime: null,
      account: null,
      machineId: null,
      heartbeatAt: 100n,
    })

    const retried = await bindExecutionRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      parentExecutionId: 'agex_parent',
      binding: { ...baseBinding, pid: 4321, machineId: 'mach_1' },
    })
    expect(retried).toBe('bound')
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
      data: { pid: 4321, machineId: 'mach_1' },
    })

    mocks.tx.execution.findFirst.mockResolvedValueOnce({ id: 'agex_1' })
    mocks.tx.executionRuntimeBinding.findUnique.mockResolvedValueOnce({
      executionId: 'agex_1',
      tenantId: 'ten_1',
      ...baseBinding,
      accountRef: 'acct_hash_1',
    })

    const updated = await bindExecutionRuntime({
      tenantId: 'ten_1',
      runId: 'run_1',
      executionId: 'agex_1',
      binding: { ...baseBinding, model: 'gpt-5.4' },
    })
    expect(updated).toBe('bound')
    expect(mocks.tx.executionRuntimeBinding.update).toHaveBeenLastCalledWith({
      where: {
        tenantId_executionId: { tenantId: 'ten_1', executionId: 'agex_1' },
      },
      data: expect.objectContaining({ model: 'gpt-5.4' }),
    })
  })
})
