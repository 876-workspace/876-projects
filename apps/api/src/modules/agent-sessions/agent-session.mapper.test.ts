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
