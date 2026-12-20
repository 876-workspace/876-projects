import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository, service, attribute, checkpoint } = vi.hoisted(() => ({
  repository: {
    retrieveExecution: vi.fn(),
    bindExecutionRuntime: vi.fn(),
    updateExternalRuntime: vi.fn(),
    updateProcessRuntime: vi.fn(),
    retrieveExecutionWithContext: vi.fn(),
    restartExecutionRuntime: vi.fn(),
    retrieveLatestReport: vi.fn(),
    createExecutionNotice: vi.fn(),
    updateExecutionIfStatus: vi.fn(),
  },
  service: { resolveEnabledTenant: vi.fn() },
  attribute: vi.fn(),
  checkpoint: vi.fn(),
}))
vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => service)
vi.mock('../../plans/index.js', () => ({ recordEndCheckpointSafely: checkpoint }))
vi.mock('../../ai-catalog/ai-catalog.attribution.js', () => ({
  attributeExecutionRuntime: attribute,
}))
const {
  bindDelegationRuntime,
  restartDelegationRuntime,
  updateDelegationRuntime,
  canTransitionRuntimeStatus,
  isTerminalRuntimeStatus,
  VALID_RUNTIME_STATUS_TRANSITIONS,
} = await import('../delivery.runtime-service.js')

describe('runtime binding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tenant' },
      error: null,
    })
    repository.retrieveExecution.mockResolvedValue({
      id: 'child',
      runId: 'run',
      parentExecutionId: 'parent',
    })
    repository.restartExecutionRuntime.mockResolvedValue({
      kind: 'restarted',
      attemptNumber: 2,
      previousRuntimeBindingId: 'child:1',
    })
  })
  it('records a restart as a new attempt on the same Execution', async () => {
    const result = await restartDelegationRuntime('org', 'child', {
      reason: 'Rex server restarted',
    })
    expect(result).toEqual({
      data: {
        restarted: true,
        attemptNumber: 2,
        previousRuntimeBindingId: 'child:1',
      },
      error: null,
    })
    expect(repository.restartExecutionRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        executionId: 'child',
        reason: 'Rex server restarted',
      })
    )
  })

  it.each([
    ['running', { kind: 'running', currentStatus: 'running' }],
    ['successful', { kind: 'successful', executionStatus: 'completed' }],
  ] as const)('refuses a %s restart with a typed error', async (_kind, outcome) => {
    repository.restartExecutionRuntime.mockResolvedValueOnce(outcome)
    const result = await restartDelegationRuntime('org', 'child', {})
    expect(result.error?.code).toBe(
      _kind === 'running'
        ? 'projects/execution-already-running'
        : 'projects/execution-already-completed'
    )
    expect(result.data).toBeNull()
  })
  it('binds only the named parent child pair and normalizes optional references', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('bound')
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'parent',
      provider: 'remote',
      authority: 'external',
    })
    expect(result.data).toEqual({ bound: true })
    expect(repository.bindExecutionRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        executionId: 'child',
        parentExecutionId: 'parent',
        binding: expect.objectContaining({
          provider: 'remote',
          authority: 'external',
          taskRef: null,
        }),
      })
    )
  })
  it('rejects another parent without writing', async () => {
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'other',
      provider: 'remote',
      authority: 'external',
    })
    expect(result.error?.code).toBe('projects/execution-not-found')
    expect(result.error?.param).toBe('parentExecutionId')
    expect(result.error?.message).toContain('parentExecutionId')
    expect(repository.bindExecutionRuntime).not.toHaveBeenCalled()
  })
  it('reports a conflicting binding', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('conflict')
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'parent',
      provider: 'remote',
      authority: 'projects',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('executionId')
    expect(result.error?.message).toContain('executionId')
  })
  it('pinpoints the conflicting field when prior binding details exist', async () => {
    repository.retrieveExecutionWithContext.mockResolvedValueOnce({
      runtimeBinding: {
        authority: 'external',
        provider: 'remote',
        harness: 'codex-cli',
      },
    })
    repository.bindExecutionRuntime.mockResolvedValue('conflict')
    const result = await bindDelegationRuntime('org', 'child', {
      parentExecutionId: 'parent',
      provider: 'remote',
      authority: 'projects',
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('authority')
    expect(result.error?.message).toContain('authority')
  })
  it('names organizationId when tenant resolution fails', async () => {
    service.resolveEnabledTenant.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/unauthorized',
        message: 'Unauthorized',
        httpStatus: 401,
      },
    })
    const result = await bindDelegationRuntime('  ', 'child', {
      parentExecutionId: 'parent',
      provider: 'remote',
      authority: 'external',
    })
    expect(result.error?.code).toBe('projects/unauthorized')
    expect(result.error?.param).toBe('organizationId')
    expect(result.error?.message).toContain('organizationId')
  })
  it('accepts external updates and reports ignored terminal or final-report observations', async () => {
    repository.updateExternalRuntime
      .mockResolvedValueOnce('updated')
      .mockResolvedValueOnce('ignored')
    const input = {
      parentExecutionId: 'parent',
      status: 'completed' as const,
      exitCode: 0,
    }
    expect((await updateDelegationRuntime('org', 'child', input)).data).toEqual(
      { updated: true }
    )
    expect((await updateDelegationRuntime('org', 'child', input)).data).toEqual(
      { updated: false }
    )
    expect(repository.updateExternalRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        status: 'completed',
        exitCode: 0,
      })
    )
  })
  it('rejects updates for Projects-owned bindings', async () => {
    repository.updateExternalRuntime.mockResolvedValue('conflict')
    expect(
      (
        await updateDelegationRuntime('org', 'child', {
          parentExecutionId: 'parent',
          status: 'running',
        })
      ).error?.code
    ).toBe('projects/invalid-request')
  })

  it.each([
    [{ kind: 'late-exit' }, true],
    [{ kind: 'unchanged' }, false],
  ])(
    'passes the observed exit time through and skips terminal side effects on %j',
    async (result, updated) => {
      repository.updateProcessRuntime.mockResolvedValueOnce(result)
      const reply = await updateDelegationRuntime('org', 'child', {
        runtimeStatus: 'exited',
        exitCode: 0,
        exitedAt: 1_765_000_010,
      })
      expect(reply).toEqual({ data: { updated }, error: null })
      expect(repository.updateProcessRuntime).toHaveBeenCalledWith(
        expect.objectContaining({
          runtimeStatus: 'exited',
          exitCode: 0,
          exitedAt: 1_765_000_010n,
        })
      )
      expect(repository.retrieveLatestReport).not.toHaveBeenCalled()
      expect(repository.createExecutionNotice).not.toHaveBeenCalled()
      expect(checkpoint).not.toHaveBeenCalled()
    }
  )

  it('does not accept an exit timestamp on a heartbeat', async () => {
    const reply = await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'running',
      heartbeat: true,
      exitedAt: 1_765_000_010,
    })
    expect(reply.error?.param).toBe('exitedAt')
    expect(repository.updateProcessRuntime).not.toHaveBeenCalled()
  })

  it('enforces the runtimeStatus transition table and rejects transitions out of terminal states', async () => {
    expect(VALID_RUNTIME_STATUS_TRANSITIONS.pending).toEqual([
      'starting',
      'connected',
      'running',
      'exited',
      'lost',
      'startup_failed',
      'cancelled',
    ])
    expect(canTransitionRuntimeStatus('pending', 'starting')).toBe('valid')
    expect(canTransitionRuntimeStatus('starting', 'running')).toBe('valid')
    expect(canTransitionRuntimeStatus('connected', 'exited')).toBe('valid')
    expect(canTransitionRuntimeStatus('running', 'lost')).toBe('valid')
    expect(canTransitionRuntimeStatus('running', 'running')).toBe('valid')
    expect(canTransitionRuntimeStatus('running', 'starting')).toBe('invalid')
    expect(canTransitionRuntimeStatus('exited', 'exited')).toBe(
      'idempotent-terminal'
    )
    expect(canTransitionRuntimeStatus('exited', 'running')).toBe('terminal')
    expect(canTransitionRuntimeStatus('lost', 'running')).toBe('terminal')
    expect(isTerminalRuntimeStatus('exited')).toBe(true)
    expect(isTerminalRuntimeStatus('lost')).toBe(true)
    expect(isTerminalRuntimeStatus('running')).toBe(false)

    repository.updateProcessRuntime.mockResolvedValue({
      kind: 'terminal',
      currentStatus: 'exited',
    })
    const res = await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'running',
      heartbeat: true,
    })
    expect(res.error?.code).toBe('projects/runtime-status-terminal')
    expect(res.error?.message).toBe(
      'Execution child already ended as exited; its process status cannot change.'
    )
  })

  it('binds observed authority with pid and machineId without requiring parentExecutionId', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('bound')
    const result = await bindDelegationRuntime('org', 'child', {
      provider: 'daemon',
      authority: 'observed',
      pid: 4242,
      machineId: 'host-1',
    })
    expect(result.data).toEqual({ bound: true })
    expect(repository.bindExecutionRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        runId: 'run',
        executionId: 'child',
        binding: expect.objectContaining({
          provider: 'daemon',
          authority: 'observed',
          pid: 4242,
          machineId: 'host-1',
        }),
      })
    )
  })
})

describe('supervised launch updates', () => {
  const context = {
    id: 'child',
    runId: 'run',
    parentExecutionId: 'parent',
    taskId: 'task_1',
    briefId: 'brf_1',
    brief: { key: 'P3' },
    runtimeBinding: { harness: 'claude', model: 'claude-sonnet-5-5' },
  }
  beforeEach(() => {
    vi.clearAllMocks()
    service.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tenant' },
      error: null,
    })
    repository.retrieveExecution.mockResolvedValue(context)
    repository.retrieveExecutionWithContext.mockResolvedValue(context)
    repository.retrieveLatestReport.mockResolvedValue(null)
    repository.updateProcessRuntime.mockResolvedValue({
      kind: 'updated',
      runtimeStatus: 'running',
    })
  })
  const notices = () =>
    repository.createExecutionNotice.mock.calls.map(([notice]) => notice)

  it('accepts a scoped parent reporting its attached child, and rejects self-written or unrelated launch provenance', async () => {
    const launchSelection = {
      source: 'run-attach' as const,
      harness: 'codex-cli',
      model: 'gpt-5',
      effort: 'high',
      account: 'codex2',
    }
    const input = {
      runtimeStatus: 'running' as const,
      pid: 1234,
      launchSelection,
    }
    const resolved = {
      harnessKey: 'codex-cli',
      canonicalModelKey: 'gpt-5',
      reasoningCanonical: 'high',
    }
    attribute.mockResolvedValueOnce(resolved)
    for (const actor of ['child', 'other']) {
      const denied = await updateDelegationRuntime('org', 'child', input, {
        delegatedExecutionId: actor,
      })
      expect(denied.error?.code).toBe('projects/forbidden')
    }
    expect(repository.updateProcessRuntime).not.toHaveBeenCalled()
    const result = await updateDelegationRuntime('org', 'child', input, {
      delegatedExecutionId: 'parent',
    })
    expect(result.error).toBeNull()
    expect(repository.updateProcessRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        executionId: 'child',
        recordedLaunch: { ...launchSelection, attribution: resolved },
      })
    )
  })

  it('records the process start time, account and model on the binding', async () => {
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'starting',
      pid: 4242,
      pidStartTime: '123456',
      account: '~/.claude-account2',
      model: 'claude-sonnet-5-5',
      machineId: 'machine_1',
    })
    expect(repository.updateProcessRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        pid: 4242,
        pidStartTime: '123456',
        account: '~/.claude-account2',
        model: 'claude-sonnet-5-5',
        machineId: 'machine_1',
      })
    )
  })

  it('records the account reference the worker ran on', async () => {
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'starting',
      accountRef: 'acct_ref_1',
    })
    expect(repository.updateProcessRuntime).toHaveBeenCalledWith(
      expect.objectContaining({ accountRef: 'acct_ref_1' })
    )
  })

  it('tells the parent a quota stop, with the limit text and reset time', async () => {
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'exited',
      endClass: 'quota',
      endReason: 'usage-limit',
      endDetail: 'usage limit reached. Resets in 2h',
      quotaResetAt: 1_800_000_000,
    })
    expect(notices()).toEqual([
      expect.objectContaining({
        kind: 'child.exited',
        recipientExecutionId: 'parent',
        summary:
          'claude/claude-sonnet-5-5 worker on Brief P3 (task_1): hit its usage limit ("usage limit reached. Resets in 2h"). Resets 08:00 UTC. Its route is suspended until then; re-delegate on another account or wait.',
      }),
    ])
  })

  it('delivers the observed reason for an empty exit-zero startup to the parent', async () => {
    const endDetail = 'Exited 0 without binding a session or recording activity.'
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'startup_failed',
      exitCode: 0,
      endClass: 'crash',
      endReason: 'no-work',
      endDetail,
    })
    expect(notices()).toEqual([
      expect.objectContaining({
        kind: 'child.exited',
        recipientExecutionId: 'parent',
        summary: expect.stringContaining(endDetail),
        payload: expect.objectContaining({
          childExecutionId: 'child',
          status: 'startup_failed',
        }),
      }),
    ])
  })

  it('preserves the daemon end format and sanitizes its evidence', async () => {
    const token = 'sk-1234567890abcdef1234567890abcdef'
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      endClass: 'quota',
      endNotice: `876-ended: quota account=agy2 bucket=claude window=weekly~ resets=2026-11-15T17:30Z run=run_1 machine=worker-2\nevidence: quota reached Authorization: Bearer ${token}\nwork: worktree /work/feature (3 files changed), report not written. Resume: delegate again.`,
    })
    const notice = notices().find((notice) => notice.kind === 'child.exited')
    expect(notice.summary).toContain(
      '876-ended: quota account=agy2 bucket=claude window=weekly~'
    )
    expect(notice.summary).toContain('\nevidence: quota reached')
    expect(notice.summary).not.toContain(token)
    expect(notice.summary).toContain(
      '\nwork: worktree /work/feature (3 files changed)'
    )
  })

  it('tells the parent a process was lost when the daemon reports lost', async () => {
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'lost',
      endClass: 'crash',
      endReason: 'lost',
      endDetail: 'machine restarted',
    })
    expect(notices()).toEqual([
      expect.objectContaining({
        kind: 'child.exited',
        summary:
          'claude/claude-sonnet-5-5 worker on Brief P3 (task_1): was lost: machine restarted. No exit status was seen. Inspect the working tree, then restart with eight76 restart --execution child.',
      }),
    ])
  })

  it('raises report-ready as its own notice, once per execution', async () => {
    await updateDelegationRuntime('org', 'child', {
      reportReady: { path: '/work/report.md', exited: false },
    })
    expect(notices()).toEqual([
      expect.objectContaining({
        kind: 'child.report-ready',
        recipientExecutionId: 'parent',
        dedupeKey: 'report-ready:child',
        summary:
          'claude/claude-sonnet-5-5 worker on Brief P3 (task_1): report ready at /work/report.md. It has not changed for 60 s and no child processes are running.',
        payload: expect.objectContaining({ exited: false }),
      }),
    ])
  })

  it('says report-ready alongside the exit when the process ended', async () => {
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'exited',
      endClass: 'ok',
      reportReady: { path: '/work/report.md', exited: true },
    })
    expect(notices().map((notice) => notice.kind)).toEqual([
      'child.exited',
      'child.report-ready',
    ])
    expect(notices()[1].summary).toBe(
      'claude/claude-sonnet-5-5 worker on Brief P3 (task_1): report ready at /work/report.md. The process has exited.'
    )
  })

  it('words the oom and killed ends for the parent', async () => {
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'exited',
      endClass: 'oom',
      endReason: 'oom',
    })
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'exited',
      endClass: 'killed',
      endReason: 'crashed',
      endDetail: 'Ended by SIGKILL.',
      signal: 'SIGKILL',
    })
    expect(notices().map((notice) => notice.summary.split('): ')[1])).toEqual([
      'was killed by the kernel for running out of memory. Nothing was finished. Retry when this machine has capacity, or use another machine.',
      'was killed (Ended by SIGKILL.). Recovery report pending. Inspect the working tree before re-delegating.',
    ])
  })

  it('forwards provider, authority, harness, threadRef, and runRef and blocks self authority writes', async () => {
    await updateDelegationRuntime('org', 'child', {
      provider: 't3',
      authority: 'external',
      harness: 'codex',
      threadRef: 'thr_123',
      runRef: 'turn_456',
      machineId: 'mach_1',
    })
    expect(repository.updateProcessRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 't3',
        authority: 'external',
        harness: 'codex',
        threadRef: 'thr_123',
        runRef: 'turn_456',
        machineId: 'mach_1',
      })
    )

    const forbidden = await updateDelegationRuntime(
      'org',
      'child',
      { authority: 'projects', runtimeStatus: 'running' },
      { delegatedExecutionId: 'child' }
    )
    expect(forbidden.error?.code).toBe('projects/forbidden')
  })

  it.each([
    ['startup_failed', 'failed', 'execution.failed'],
    ['lost', 'interrupted', 'execution.interrupted'],
  ] as const)(
    'moves a queued execution out of queued when runtimeStatus becomes %s so failed launches release worker slots',
    async (runtimeStatus, terminalStatus, eventType) => {
      repository.retrieveExecution.mockResolvedValue({
        id: 'child',
        runId: 'run',
        parentExecutionId: 'parent',
        status: 'queued',
      })
      repository.updateExecutionIfStatus.mockResolvedValue({
        id: 'child',
        status: terminalStatus,
      })

      const res = await updateDelegationRuntime('org', 'child', {
        runtimeStatus,
        exitCode: 1,
        terminationReason: 'Launch failed before handshake.',
      })

      expect(res.data).toEqual({ updated: true })
      expect(repository.updateExecutionIfStatus).toHaveBeenCalledWith(
        'tenant',
        'child',
        'queued',
        expect.objectContaining({
          status: terminalStatus,
          finishedAt: expect.any(BigInt),
          exitCode: 1,
          terminationReason: 'Launch failed before handshake.',
          updatedAt: expect.any(BigInt),
        }),
        expect.objectContaining({
          eventType,
          actorType: 'system',
          occurredAt: expect.any(BigInt),
        })
      )
    }
  )

  it('does not overwrite an already-running execution via queued slot transition', async () => {
    repository.retrieveExecution.mockResolvedValue({
      id: 'child',
      runId: 'run',
      parentExecutionId: 'parent',
      status: 'running',
    })
    await updateDelegationRuntime('org', 'child', {
      runtimeStatus: 'startup_failed',
    })
    expect(repository.updateExecutionIfStatus).not.toHaveBeenCalled()
  })

  it('reconciles observed daemon bind over a legacy local binding instead of returning invalid-request conflict', async () => {
    repository.bindExecutionRuntime.mockResolvedValue('conflict')
    repository.retrieveExecutionWithContext.mockResolvedValue({
      id: 'child',
      runId: 'run',
      parentExecutionId: null,
      runtimeBinding: {
        provider: 'local',
        authority: 'observed',
      },
    })
    repository.updateProcessRuntime.mockResolvedValue({
      kind: 'updated',
      runtimeStatus: 'running',
    })

    const res = await bindDelegationRuntime('org', 'child', {
      provider: '876-daemon',
      authority: 'observed',
      pid: 4321,
      machineId: 'mach_1',
    })

    expect(res.data).toEqual({ bound: true })
    expect(repository.updateProcessRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'child',
        provider: '876-daemon',
        authority: 'observed',
        pid: 4321,
        machineId: 'mach_1',
      })
    )
  })
})
