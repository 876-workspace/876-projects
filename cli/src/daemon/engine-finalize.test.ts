import { describe, expect, it, vi } from 'vitest'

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
      session: vi.fn().mockResolvedValue(null),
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
