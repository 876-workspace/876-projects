import { createHash } from 'node:crypto'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  LiveBroker,
  type BrokerBinding,
  type NativeTaskSyncSnapshot,
} from '../broker'

function binding(overrides: Partial<BrokerBinding> = {}): BrokerBinding {
  return {
    organizationId: 'org_1',
    projectId: 'prj_1',
    runId: 'imprun_1',
    executionId: 'agex_1',
    harnessSessionId: 'hses_1',
    harnessKey: 'codex',
    nativeSessionId: 'native_1',
    observerId: 'rtobs_1',
    observerIncarnation: 'inc_1',
    capabilityRevision: 7,
    ...overrides,
  }
}

async function mirrorBroker() {
  const dataDir = await mkdtemp(join(tmpdir(), 'live-mirror-'))
  const syncNativeTasks =
    vi.fn<
      (
        runId: string,
        snapshot: NativeTaskSyncSnapshot
      ) => Promise<{ ok: boolean }>
    >()
  syncNativeTasks.mockResolvedValue({ ok: true })
  const broker = new LiveBroker({
    dataDir,
    server: {
      readAdmission: vi.fn(async () => ({
        state: 'admitted' as const,
        reasonCode: 'harness-version-uncertified' as const,
        level: 'L1' as const,
      })),
      syncNativeTasks,
      verifyAttach: vi.fn(async () => {
        throw new Error('verifyAttach not stubbed')
      }),
    },
  })
  broker.setBinding(binding())
  return { broker, dataDir, syncNativeTasks }
}

describe('broker todo mirror', () => {
  it('syncs full-list snapshots with title-stable identities', async () => {
    const { broker, syncNativeTasks } = await mirrorBroker()
    const result = await broker.mirrorTodos({
      harness: 'codex',
      sessionId: 'native_1',
      extraction: {
        kind: 'full-list',
        items: [
          { text: 'Reproduce failure', status: 'completed' },
          { text: 'Fix root cause', status: 'in_progress' },
        ],
      },
    })
    expect(result).toEqual({ accepted: true })
    await broker.flushTodos()
    expect(syncNativeTasks).toHaveBeenCalledOnce()
    const [runId, snapshot] = syncNativeTasks.mock.calls[0]!
    expect(runId).toBe('imprun_1')
    expect(snapshot.source).toEqual({
      harnessKey: 'codex',
      sessionId: 'hses_1',
      listId: 'native-todos:imprun_1',
    })
    expect(snapshot.authoritative).toBe(true)
    expect(snapshot.tasks).toEqual([
      {
        externalTaskId: `title:${createHash('sha256').update('Reproduce failure').digest('hex')}`,
        title: 'Reproduce failure',
        content: 'Reproduce failure',
        status: 'completed',
        position: 0,
      },
      {
        externalTaskId: `title:${createHash('sha256').update('Fix root cause').digest('hex')}`,
        title: 'Fix root cause',
        content: 'Fix root cause',
        status: 'in-progress',
        position: 1,
      },
    ])
  })

  it('dedupes repeated titles within one snapshot', async () => {
    const { broker, syncNativeTasks } = await mirrorBroker()
    await broker.mirrorTodos({
      harness: 'codex',
      sessionId: 'native_1',
      extraction: {
        kind: 'full-list',
        items: [
          { text: 'Same', status: 'pending' },
          { text: 'Same', status: 'pending' },
        ],
      },
    })
    await broker.flushTodos()
    const [, snapshot] = syncNativeTasks.mock.calls[0]!
    expect(snapshot.tasks).toHaveLength(1)
  })

  it('merges Task deltas into a separate list that never clobbers todos', async () => {
    const { broker, syncNativeTasks } = await mirrorBroker()
    await broker.mirrorTodos({
      harness: 'claude-code',
      sessionId: 'native_1',
      extraction: { kind: 'task-created', taskId: 't1', subject: 'Auth' },
    })
    await broker.mirrorTodos({
      harness: 'claude-code',
      sessionId: 'native_1',
      extraction: { kind: 'task-completed', taskId: 't1', subject: 'Auth' },
    })
    await broker.flushTodos()
    expect(syncNativeTasks).toHaveBeenCalledOnce()
    const [, snapshot] = syncNativeTasks.mock.calls[0]!
    expect(snapshot.source.listId).toBe('native-tasks:imprun_1')
    expect(snapshot.tasks).toEqual([
      {
        externalTaskId: 'task:t1',
        title: 'Auth',
        content: 'Auth',
        status: 'completed',
        position: 0,
      },
    ])
  })

  it('skips unchanged snapshots without a server round-trip', async () => {
    const { broker, syncNativeTasks } = await mirrorBroker()
    const extraction = {
      kind: 'full-list' as const,
      items: [{ text: 'A', status: 'pending' as const }],
    }
    await broker.mirrorTodos({
      harness: 'codex',
      sessionId: 'native_1',
      extraction,
    })
    await broker.flushTodos()
    await broker.mirrorTodos({
      harness: 'codex',
      sessionId: 'native_1',
      extraction,
    })
    await broker.flushTodos()
    expect(syncNativeTasks).toHaveBeenCalledOnce()
  })

  it('reports no-binding instead of syncing the unknown', async () => {
    const { broker, dataDir, syncNativeTasks } = await mirrorBroker()
    const result = await broker.mirrorTodos({
      harness: 'codex',
      sessionId: 'native_unknown',
      extraction: { kind: 'full-list', items: [] },
    })
    expect(result).toEqual({ accepted: false, reason: 'no-binding' })
    await broker.flushTodos()
    expect(syncNativeTasks).not.toHaveBeenCalled()
    const ledger = await readFile(
      join(dataDir, 'guard-decisions.jsonl'),
      'utf8'
    )
    expect(ledger).toContain('no-binding')
  })

  it('persists the Task map across restarts', async () => {
    const { broker, dataDir, syncNativeTasks } = await mirrorBroker()
    await broker.mirrorTodos({
      harness: 'claude-code',
      sessionId: 'native_1',
      extraction: { kind: 'task-created', taskId: 't1', subject: 'Auth' },
    })
    await broker.flushTodos()
    expect(syncNativeTasks).toHaveBeenCalledOnce()
    const restarted = new LiveBroker({
      dataDir,
      server: {
        readAdmission: vi.fn(async () => ({
          state: 'admitted' as const,
          reasonCode: null,
          level: 'L1' as const,
        })),
        syncNativeTasks,
        verifyAttach: vi.fn(async () => {
          throw new Error('verifyAttach not stubbed')
        }),
      },
    })
    restarted.setBinding(binding())
    await restarted.mirrorTodos({
      harness: 'claude-code',
      sessionId: 'native_1',
      extraction: { kind: 'task-completed', taskId: 't1', subject: 'Auth' },
    })
    await restarted.flushTodos()
    const [, snapshot] = syncNativeTasks.mock.calls[1]!
    expect(snapshot.tasks).toEqual([
      {
        externalTaskId: 'task:t1',
        title: 'Auth',
        content: 'Auth',
        status: 'completed',
        position: 0,
      },
    ])
  })
})
