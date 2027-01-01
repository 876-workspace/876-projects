import { describe, expect, it, vi } from 'vitest'

import type { AgentSession } from '@876/projects'
import { childStatusOf, formatChildLines } from '@876/projects/agent-daemon'
import type { ServerAdmission } from './admission-board.js'
import { Engine } from './engine.js'
import { emptyState, type Entry } from './state.js'
import type { Journal } from './journal.js'
import type { Outbox } from './outbox.js'
import type { DaemonApi } from './api.js'
import { changesSince, remoteUrl } from './baseline.js'

vi.mock('./baseline.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./baseline.js')>()
  return {
    ...mod,
    changesSince: vi.fn(),
    remoteUrl: vi.fn(),
  }
})

function createDummyEngine(options: {
  api?: Partial<DaemonApi>
  enqueue?: ReturnType<typeof vi.fn>
  admission?: Pick<ServerAdmission, 'finish'>
}) {
  const journal = {
    append: vi.fn().mockResolvedValue(undefined),
  } as unknown as Journal

  const enqueue = options.enqueue ?? vi.fn().mockResolvedValue(undefined)
  const outbox = {
    enqueue,
    flush: vi.fn().mockResolvedValue(undefined),
  } as unknown as Outbox

  const engine = new Engine({
    homeDir: '/tmp/test',
    paths: {
      dir: '/tmp/test',
      socket: '/tmp/test/d.sock',
      lock: '/tmp/test/d.lock',
      state: '/tmp/test/state.json',
      journal: '/tmp/test/journal.jsonl',
      outbox: '/tmp/test/outbox.jsonl',
      log: '/tmp/test/daemon.log',
      runs: '/tmp/test/runs',
    },
    machineId: 'host_test',
    state: emptyState(),
    journal,
    outbox,
    api: () => (options.api as DaemonApi) ?? null,
    admission: options.admission as ServerAdmission | undefined,
    log: () => {},
    timing: {
      reportWaitMs: 0,
      reportPollMs: 5,
    },
  })

  return { engine, enqueue }
}

function baseEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'entry_1',
    managed: false,
    phase: 'exited',
    pid: 1234,
    startTime: '100',
    executionId: 'agex_1',
    parentExecutionId: null,
    briefId: null,
    nativeRef: null,
    cwd: '/tmp/repo',
    registeredAt: 1000,
    spawnedAt: null,
    baseline: {
      root: '/tmp/repo',
      head: 'rev_base_1',
      dirty: {},
    },
    launch: null,
    deadlineAt: null,
    startupUnconfirmed: false,
    sharedTree: false,
    exit: {
      code: 0,
      signal: null,
      known: true,
      at: 2000,
      cause: 'exit',
      detail: null,
    },
    recoveryReportId: null,
    reportReadyAt: null,
    runtimeStatus: null,
    endReason: null,
    reportId: null,
    seq: 1,
    finalizedAt: null,
    ...overrides,
  }
}

describe('Engine finalization after cancellation', () => {
  const queuedWorker = () =>
    baseEntry({
      managed: true,
      phase: 'queued',
      parentExecutionId: 'agex_parent',
      pid: null,
      startTime: null,
      spawnedAt: null,
      baseline: null,
      exit: null,
    })

  it('a launch cancelled while queued ends as cancelled with no report', async () => {
    const reports = vi.fn().mockResolvedValue([])
    const { engine, enqueue } = createDummyEngine({
      api: { reports, wholeSession: vi.fn().mockResolvedValue(null) },
    })
    const entry = queuedWorker()
    engine.state.entries[entry.id] = entry

    await expect(engine.cancel('agex_1')).resolves.toBe(true)

    expect(reports).not.toHaveBeenCalled()
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(
      'end:agex_1',
      'agex_1',
      expect.objectContaining({
        kind: 'end-session',
        body: expect.objectContaining({ outcome: 'cancelled' }),
      })
    )
    expect(engine.state.entries[entry.id]).toMatchObject({
      phase: 'finalized',
      runtimeStatus: 'cancelled',
      reportId: null,
    })

    const child = childStatusOf({
      id: 'agex_1',
      state: 'ended',
      outcome: 'cancelled',
      processStatus: 'pending',
      startedAt: new Date(1000).toISOString(),
      identity: { harness: { value: null }, model: { value: null } },
    } as AgentSession)
    expect(formatChildLines(child, 2000)).toEqual([
      expect.stringContaining('agex_1  cancelled'),
      expect.stringContaining(
        'report: none   review: not reviewed   next: none'
      ),
    ])
  })

  it('a launch cancelled while queued finishes its request as cancelled', async () => {
    const finish = vi.fn().mockResolvedValue(undefined)
    const { engine } = createDummyEngine({ admission: { finish } })
    const entry = queuedWorker()
    engine.state.entries[entry.id] = entry

    await engine.cancel('agex_1', 'no longer needed')

    expect(finish).toHaveBeenCalledExactlyOnceWith(
      'agex_1',
      null,
      'cancelled',
      'cancelled by orchestrator: no longer needed'
    )
  })

  it('a worker that started and was cancelled still gets a recovery report', async () => {
    const { engine, enqueue } = createDummyEngine({
      api: {
        reports: vi.fn().mockResolvedValue([]),
        wholeSession: vi.fn().mockResolvedValue(null),
      },
    })
    const entry = baseEntry({
      ...queuedWorker(),
      phase: 'exited',
      spawnedAt: 1000,
      exit: {
        cause: 'cancelled',
        at: 2000,
        code: null,
        signal: 'SIGTERM',
        known: true,
        detail: null,
      },
    })
    engine.state.entries[entry.id] = entry

    await (
      engine as unknown as { finalize: (e: Entry) => Promise<void> }
    ).finalize(entry)

    expect(enqueue).toHaveBeenCalledWith(
      expect.stringMatching(/^report:/),
      'agex_1',
      expect.objectContaining({ kind: 'report' })
    )
    expect(enqueue).toHaveBeenCalledWith(
      'end:agex_1',
      'agex_1',
      expect.objectContaining({
        kind: 'end-session',
        body: expect.objectContaining({ outcome: 'cancelled' }),
      })
    )
  })
})

describe('Engine finalize changes outbox operation', () => {
  it('enqueues one changes op with capped 2000 paths when baseline and changes exist', async () => {
    const allPaths = Array.from({ length: 2005 }, (_, i) => `src/file_${i}.ts`)
    vi.mocked(changesSince).mockResolvedValueOnce({
      paths: allPaths,
      diffStat: '2005 files changed',
    })
    vi.mocked(remoteUrl).mockResolvedValueOnce(
      'https://github.com/example/repo.git'
    )

    const { engine, enqueue } = createDummyEngine({})
    const entry = baseEntry()

    await (
      engine as unknown as { finalize: (e: Entry) => Promise<void> }
    ).finalize(entry)

    expect(enqueue).toHaveBeenCalledWith(
      'changes:agex_1',
      'agex_1',
      expect.objectContaining({
        kind: 'changes',
        body: {
          remoteUrl: 'https://github.com/example/repo.git',
          baseRevision: 'rev_base_1',
          truncated: true,
          paths: allPaths
            .slice(0, 2000)
            .map((path) => ({ path, status: 'modified' })),
        },
      })
    )
  })

  it('enqueues changes op even when worker report exists', async () => {
    vi.mocked(changesSince).mockResolvedValueOnce({
      paths: ['src/a.ts', 'src/b.ts'],
      diffStat: '2 files changed',
    })
    vi.mocked(remoteUrl).mockResolvedValueOnce(null)

    const fakeApi: Partial<DaemonApi> = {
      reports: vi.fn().mockResolvedValue([
        {
          id: 'rep_worker_1',
          executionId: 'agex_1',
          kind: 'summary',
          status: 'final',
        },
      ]),
      wholeSession: vi.fn().mockResolvedValue(null),
    }

    const { engine, enqueue } = createDummyEngine({ api: fakeApi })
    const entry = baseEntry({
      managed: true, // owes report
    })

    await (
      engine as unknown as { finalize: (e: Entry) => Promise<void> }
    ).finalize(entry)

    expect(enqueue).toHaveBeenCalledWith(
      'changes:agex_1',
      'agex_1',
      expect.objectContaining({
        kind: 'changes',
        body: {
          baseRevision: 'rev_base_1',
          truncated: false,
          paths: [
            { path: 'src/a.ts', status: 'modified' },
            { path: 'src/b.ts', status: 'modified' },
          ],
        },
      })
    )
  })

  it('enqueues nothing for changes without a baseline', async () => {
    const { engine, enqueue } = createDummyEngine({})
    const entry = baseEntry({ baseline: null })

    await (
      engine as unknown as { finalize: (e: Entry) => Promise<void> }
    ).finalize(entry)

    const calls = enqueue.mock.calls
    const changesCalls = calls.filter((call) => call[2]?.kind === 'changes')
    expect(changesCalls).toHaveLength(0)
  })
})

describe('Engine finalize for a worker that did no work (PROJ-226)', () => {
  it('fails a tapped agy worker that left no trace and reports its output tail', async () => {
    const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = await mkdtemp(join(tmpdir(), 'proj226-'))
    try {
      await mkdir(join(dir, 'runs'), { recursive: true })
      await writeFile(
        join(dir, 'runs', 'agex_1.log'),
        'root agent idle; waiting for 3 background task(s) to finish\n'
      )
      vi.mocked(changesSince).mockResolvedValueOnce({
        paths: [],
        diffStat: '',
      })
      vi.mocked(remoteUrl).mockResolvedValueOnce(null)
      const { engine, enqueue } = createDummyEngine({
        api: {
          reports: vi.fn().mockResolvedValue([]),
          wholeSession: vi.fn().mockResolvedValue(null),
        },
      })
      ;(
        engine as unknown as { options: { paths: { runs: string } } }
      ).options.paths.runs = join(dir, 'runs')
      const entry = baseEntry({
        managed: true,
        spawnedAt: 1000,
        exit: {
          code: 0,
          signal: null,
          known: true,
          at: 1000 + 16 * 60_000,
          cause: 'exit',
          detail: null,
        },
        launch: {
          command: ['agy', '--print', 'work'],
          harness: 'agy',
          profile: 'agy1-sonnet',
          tap: {
            harness: 'agy',
            organizationId: 'org_1',
            projectId: 'prj_1',
            level: 'tool-metadata',
          },
        } as unknown as Entry['launch'],
      })
      ;(
        engine as unknown as { state: { entries: Record<string, Entry> } }
      ).state.entries[entry.id] = entry

      await (
        engine as unknown as { finalize: (e: Entry) => Promise<void> }
      ).finalize(entry)

      const reportCall = enqueue.mock.calls.find(
        ([, , op]) => (op as { kind: string }).kind === 'report'
      )
      expect(reportCall).toBeDefined()
      const body = (reportCall![2] as { body: Record<string, string> }).body
      expect(body).toMatchObject({ status: 'final', result: 'failed' })
      expect(body.title).toContain('did no work')
      expect(body.bodyMarkdown).toContain(
        'root agent idle; waiting for 3 background task(s) to finish'
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
