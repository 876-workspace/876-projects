import { describe, expect, it } from 'vitest'
import {
  mapSession,
  sessionTree,
  titleCandidates,
  type SessionRow,
} from './agent-session.mapper.js'

const RUN = 'Resume PROJ restructure: delegate PROJ-61, PROJ-59 to Codex'
const issue = { id: 'i0', identifier: 'PROJ-60', title: RUN, goalId: null }
const run = { id: 'r1', projectId: 'p', title: RUN, issue, steps: [] }

function row(over: Record<string, unknown>): SessionRow {
  return {
    id: 'x',
    tenantId: 't',
    runId: 'r1',
    run,
    parentExecutionId: 'root',
    delegationDepth: 1,
    role: 'implementer',
    sessionTitle: null,
    assignedIssue: null,
    task: null,
    brief: null,
    taskId: null,
    briefId: null,
    runtimeBinding: null,
    assignedTasks: [],
    harnessKey: 'codex-cli',
    modelKey: null,
    rawModelIdentifier: null,
    createdAt: 1n,
    startedAt: 1n,
    finishedAt: null,
    lastServerActivityAt: null,
    identitySources: null,
    runtimeConfiguration: null,
    ...over,
  } as unknown as SessionRow
}
const root = row({
  id: 'root',
  parentExecutionId: null,
  delegationDepth: 0,
  role: 'orchestrator',
  sessionTitle: 'orchestrator',
  startedAt: 0n,
})

describe('titleCandidates', () => {
  it('keeps the Run title for the root', () => {
    expect(titleCandidates(root)[0]).toBe(RUN)
  })
  it('names a worker from its Task, not the Run', () => {
    const worker = row({
      sessionTitle: RUN,
      task: { id: 'k1', title: 'PROJ-61 goals over MCP (Codex)' },
      assignedIssue: { id: 'i1', identifier: 'PROJ-61', title: 'Goals MCP' },
    })
    expect(titleCandidates(worker, [root])).toEqual([
      'Goals over MCP',
      'Goals MCP',
      'Untitled work',
    ])
  })
  it('uses the assigned issue title without its key', () => {
    const worker = row({
      sessionTitle: 'general-purpose',
      assignedIssue: { id: 'i1', identifier: 'PROJ-61', title: 'Goals MCP' },
    })
    expect(titleCandidates(worker, [root])[0]).toBe('Goals MCP')
  })
})

describe('sessionTree sibling names', () => {
  const a = row({
    id: 'a',
    taskId: 'k1',
    task: { id: 'k1', title: 'Wire MCP' },
    brief: { id: 'b1', title: 'Shared brief' },
    briefId: 'b1',
  })
  const b = row({
    id: 'b',
    taskId: 'k2',
    task: { id: 'k2', title: 'Add type' },
    brief: { id: 'b1', title: 'Shared brief' },
    briefId: 'b1',
    startedAt: 2n,
  })
  const retry = row({
    id: 'c',
    taskId: 'k1',
    task: { id: 'k1', title: 'Wire MCP' },
    brief: { id: 'b1', title: 'Shared brief' },
    briefId: 'b1',
    startedAt: 3n,
  })
  const names = (rows: SessionRow[]) =>
    Object.fromEntries(
      sessionTree(rows)[0]!.children!.map((c) => [c.id, c.title])
    )
  it('tells siblings with the same Brief apart', () => {
    expect(names([root, a, b])).toEqual({ a: 'Shared brief', b: 'Add type' })
  })
  it('keeps one name for retries of the same task', () => {
    expect(names([root, a, retry])).toEqual({
      a: 'Shared brief',
      c: 'Shared brief',
    })
  })
})

describe('mapSession endReason', () => {
  const ended = (terminationReason: string | null) =>
    mapSession(
      row({
        id: 'w',
        finishedAt: 9n,
        sessionOutcome: 'failed',
        terminationReason,
      }),
      'root'
    ).endReason

  it('parses a recorded category and detail', () => {
    expect(ended('usage-limit: Limit reached.')).toEqual({
      reason: 'usage-limit',
      detail: 'Limit reached.',
    })
    expect(ended('auto-ended: No server activity.')?.reason).toBe('auto-ended')
  })
  it('leaves old free-text and empty reasons as no reason', () => {
    expect(ended(null)).toBeNull()
    expect(ended('launch timeout after 5000ms')).toBeNull()
  })
  it('sanitizes and caps detail already stored on existing rows', () => {
    const detail = ended(
      `crashed: boom sk-abcdefghijklmnopqrstuvwxyz123456\nline two ${'x'.repeat(400)}`
    )!.detail!
    expect(detail).not.toContain('sk-abcdefghijklmnop')
    expect(detail).not.toContain('\n')
    expect(detail.length).toBeLessThanOrEqual(140)
  })
})

describe('launchFailed', () => {
  const ended = { finishedAt: 5n, sessionOutcome: 'failed' }
  it('flags an ended session that never reached the server', () => {
    const mapped = mapSession(
      row({ ...ended, terminationReason: 'startup-timeout' }),
      'root'
    )
    expect(mapped.launchFailed).toBe(true)
    expect(mapped.endReason?.reason).toBe('startup-timeout')
  })
  it('flags a startup usage limit even after the connect touch', () => {
    const mapped = mapSession(
      row({
        ...ended,
        lastServerActivityAt: 2n,
        terminationReason: 'usage-limit',
      }),
      'root'
    )
    expect(mapped.launchFailed).toBe(true)
  })
  it('does not flag real work, completed or running sessions', () => {
    const worked = row({
      ...ended,
      lastServerActivityAt: 2n,
      terminationReason: 'crashed',
      assignedTasks: [
        { id: 'k', title: 'T', status: 'pending', position: 0, issueId: 'i0' },
      ],
    })
    expect(mapSession(worked, 'root').launchFailed).toBe(false)
    expect(
      mapSession(row({ finishedAt: 5n, sessionOutcome: 'completed' }), 'root')
        .launchFailed
    ).toBe(false)
    expect(mapSession(row({}), 'root').launchFailed).toBe(false)
  })
})

describe('process fields, attempts, nativeRef, and cross-Run trees', () => {
  it('maps processStatus, processHeartbeatAt, processAuthority, nativeRef, and attempt numbers', () => {
    const attempt1 = row({
      id: 'att1',
      briefId: 'b1',
      nativeRef: 'codex:thr_1',
      createdAt: 10n,
      startedAt: 10n,
      finishedAt: 20n,
      sessionOutcome: 'failed',
      runtimeBinding: {
        provider: 'codex',
        authority: 'projects',
        accessMode: 'standard',
        runtimeStatus: 'exited',
        heartbeatAt: 18n,
        exitCode: 1,
        terminationReason: null,
      },
    })
    const attempt2 = row({
      id: 'att2',
      briefId: 'b1',
      nativeRef: 'codex:thr_2',
      continuationOfExecutionId: 'att1',
      createdAt: 30n,
      startedAt: 30n,
      runtimeBinding: {
        provider: 'codex',
        authority: 'observed',
        accessMode: null,
        runtimeStatus: 'running',
        heartbeatAt: 35n,
        exitCode: null,
        terminationReason: null,
      },
    })
    const tree = sessionTree([root, attempt1, attempt2], 40_000)
    const children = tree[0]!.children!
    expect(children).toHaveLength(2)
    const byId = Object.fromEntries(children.map((c) => [c.id, c]))
    expect(byId.att1).toMatchObject({
      id: 'att1',
      briefId: 'b1',
      attempt: 1,
      nativeRef: 'codex:thr_1',
      processStatus: 'exited',
      processHeartbeatAt: '1970-01-01T00:00:18.000Z',
      processAuthority: 'projects',
      state: 'ended',
    })
    expect(byId.att2).toMatchObject({
      id: 'att2',
      briefId: 'b1',
      attempt: 2,
      nativeRef: 'codex:thr_2',
      processStatus: 'running',
      processHeartbeatAt: '1970-01-01T00:00:35.000Z',
      processAuthority: 'observed',
      state: 'active',
    })
  })

  it('nests a child execution from Run B under its parent in Run A', () => {
    const runB = {
      id: 'r2',
      projectId: 'p',
      title: 'Sub-issue run',
      issue: {
        id: 'i2',
        identifier: 'PROJ-62',
        title: 'Sub-issue',
        goalId: null,
      },
      steps: [],
    }
    const childInRunB = row({
      id: 'child-b',
      runId: 'r2',
      run: runB,
      parentExecutionId: 'root',
      delegationDepth: 1,
    })
    const tree = sessionTree([root, childInRunB])
    expect(tree).toHaveLength(1)
    expect(tree[0]!.id).toBe('root')
    expect(tree[0]!.children).toHaveLength(1)
    expect(tree[0]!.children![0]).toMatchObject({
      id: 'child-b',
      runId: 'r2',
      parentId: 'root',
      rootId: 'root',
    })
  })

  it('exposes threadRef, runRef, machineId, and pid on session runtime', () => {
    const mapped = mapSession(
      row({
        runtimeBinding: {
          provider: 't3',
          authority: 'external',
          accessMode: 'standard',
          threadRef: 'thr_123',
          runRef: 'turn_456',
          machineId: 'mach_1',
          pid: 4321,
          runtimeStatus: 'running',
          heartbeatAt: 50n,
          runtimeUpdatedAt: 50n,
          metadata: null,
        },
      })
    )
    expect(mapped.runtime).toMatchObject({
      provider: 't3',
      authority: 'external',
      accessMode: 'standard',
      threadRef: 'thr_123',
      runRef: 'turn_456',
      machineId: 'mach_1',
      pid: 4321,
    })
  })
})
