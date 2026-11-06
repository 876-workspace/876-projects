import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  launch: vi.fn(),
  bind: vi.fn(),
  activity: vi.fn(),
  updateActivity: vi.fn(),
  update: vi.fn(),
  resolve: vi.fn(),
  readCredentials: vi.fn(),
  heartbeat: vi.fn(),
  finish: vi.fn(),
}))
vi.mock('./launch.js', () => ({
  launchAgent: mocks.launch,
  harnessIdentity: () => ({}),
}))
vi.mock('./projects.js', () => ({
  resolveLaunchProjectsConfig: mocks.resolve,
  createLaunchProjectsClient: () => ({
    bindRuntime: mocks.bind,
    sessionActivity: mocks.activity,
    sessionUpdate: mocks.updateActivity,
    updateExecution: mocks.update,
    dispatchHeartbeat: mocks.heartbeat,
    dispatchFinish: mocks.finish,
  }),
}))
vi.mock('./integration/credentials.js', () => ({
  readCredentials: mocks.readCredentials,
}))
const { runSupervisor } = await import('./supervisor.js')

describe('detached supervisor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolve.mockReturnValue({
      data: { baseUrl: 'http://example' },
      error: null,
    })
    mocks.readCredentials.mockResolvedValue(null)
    mocks.bind.mockResolvedValue({ data: { bound: true }, error: null })
    mocks.activity.mockResolvedValue({
      data: {
        lastActivityAt: '2026-01-01T00:00:00Z',
        state: 'active',
        outcome: null,
        summary: null,
      },
      error: null,
    })
    mocks.updateActivity.mockResolvedValue({ data: { id: 'child' }, error: null })
    mocks.update.mockResolvedValue({ data: { id: 'child' }, error: null })
    mocks.heartbeat.mockResolvedValue({ data: { accepted: true }, error: null })
    mocks.finish.mockResolvedValue({
      data: { state: 'completed' },
      error: null,
    })
  })
  it('binds the prepared child and reports connection only after server activity', async () => {
    let release: (() => void) | undefined
    mocks.launch.mockImplementation(async (_host, _request, deps) => {
      deps.onSpawn(123, 'child')
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { executionId: 'child', error: null }
    })
    const notify = vi.fn()
    const work = runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 30000,
      },
      notify
    )
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith({
        ok: true,
        executionId: 'child',
        status: 'connected',
      })
    )
    expect(mocks.bind).toHaveBeenCalledWith(
      'child',
      expect.objectContaining({
        parentExecutionId: 'parent',
        authority: 'projects',
      })
    )
    release?.()
    await work
  })
  it('forwards captured Codex JSONL to the activity updater', async () => {
    let release: (() => void) | undefined
    mocks.launch.mockImplementation(async (_host, _request, deps) => {
      deps.onSpawn(123, 'child')
      deps.onStdout(
        `${JSON.stringify({ type: 'exec_command_begin', command: 'pnpm vitest run private.test.ts' })}\n`
      )
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { executionId: 'child', exitCode: 0, error: null }
    })
    const work = runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex', 'exec', 'work'],
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 30000,
      },
      vi.fn()
    )
    await vi.waitFor(() =>
      expect(mocks.updateActivity).toHaveBeenCalledWith(
        'child',
        expect.objectContaining({
          activity: expect.objectContaining({
            text: 'Running a package script',
            kind: 'running',
            source: 'tool',
          }),
        })
      )
    )
    expect(JSON.stringify(mocks.updateActivity.mock.calls)).not.toContain('private.test.ts')
    release?.()
    await work
  })
  it('reports a binding failure without starting a worker', async () => {
    mocks.bind.mockResolvedValue({ data: null, error: 'binding rejected' })
    const notify = vi.fn()
    await runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 30000,
      },
      notify
    )
    expect(mocks.launch).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, error: 'binding rejected' })
    )
    expect(mocks.update).toHaveBeenCalledWith(
      'child',
      expect.objectContaining({ status: 'failed' })
    )
  })
  it('confirms startup for a legacy tracked launch after its execution connects', async () => {
    let release: (() => void) | undefined
    mocks.launch.mockImplementation(async (_host, _request, deps) => {
      deps.onSpawn(123, 'legacy-child')
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { executionId: 'legacy-child', error: null }
    })
    const notify = vi.fn()
    const work = runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          tracked: { runId: 'run', parentExecutionId: 'parent' },
        },
        startupTimeoutMs: 30000,
      },
      notify
    )
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith({
        ok: true,
        executionId: 'legacy-child',
        status: 'connected',
      })
    )
    expect(mocks.bind).not.toHaveBeenCalled()
    release?.()
    await work
  })
  it('closes a prepared execution when preflight fails after the startup timeout', async () => {
    let release: (() => void) | undefined
    mocks.launch.mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { executionId: null, error: 'preflight failed' }
    })
    const notify = vi.fn()
    const work = runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 5,
      },
      notify
    )
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          ok: false,
          error: 'Worker did not connect before the startup timeout.',
        })
      )
    )
    release?.()
    await work
    expect(mocks.update).toHaveBeenCalledWith(
      'child',
      expect.objectContaining({
        status: 'failed',
        terminationReason: 'crashed: preflight failed',
      })
    )
  })
  it('reports early death when the worker exits before connecting', async () => {
    mocks.launch.mockResolvedValue({
      executionId: 'child',
      exitCode: 1,
      error: 'command exited with code 1',
    })
    const notify = vi.fn()
    await runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 30000,
      },
      notify
    )
    expect(notify).toHaveBeenCalledWith({
      ok: false,
      executionId: 'child',
      status: 'failed',
      error: 'command exited with code 1',
    })
    expect(mocks.heartbeat).not.toHaveBeenCalled()
    expect(mocks.finish).not.toHaveBeenCalled()
  })

  it('reports early death when the worker session ended before connecting', async () => {
    let release: (() => void) | undefined
    mocks.activity.mockResolvedValue({
      data: {
        lastActivityAt: null,
        state: 'ended',
        outcome: 'failed',
        summary: 'Worker hit a blocker',
      },
      error: null,
    })
    mocks.launch.mockImplementation(async (_host, _request, deps) => {
      deps.onSpawn(123, 'child')
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { executionId: 'child', exitCode: 0, error: null }
    })
    const notify = vi.fn()
    const work = runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 30000,
      },
      notify
    )
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith({
        ok: false,
        executionId: 'child',
        status: 'failed',
        error: 'Worker hit a blocker',
      })
    )
    release?.()
    await work
  })

  it('records the worktree revisions around a queued worker', async () => {
    mocks.launch.mockImplementation(async (_host, _request, deps) => {
      deps.onSpawn(123, 'child')
      return { executionId: 'child', exitCode: 0, error: null }
    })
    await runSupervisor(
      {
        request: {
          harnessId: 'codex',
          command: ['codex'],
          cwd: process.cwd(),
          tracked: {
            runId: 'run',
            parentExecutionId: 'parent',
            prepared: { executionId: 'child', claim: 'claim' },
          },
        },
        startupTimeoutMs: 30000,
        queue: { itemId: 'item', leaseId: 'lease', leaseSeconds: 120 },
      },
      vi.fn()
    )
    expect(mocks.heartbeat).toHaveBeenCalledWith(
      'run',
      'item',
      expect.objectContaining({
        baseRevision: expect.stringMatching(/^[0-9a-f]{40,64}$/),
      })
    )
    expect(mocks.finish).toHaveBeenCalledWith(
      'run',
      'item',
      expect.objectContaining({
        resultRevision: expect.stringMatching(/^[0-9a-f]{40,64}$/),
      })
    )
  })
})
