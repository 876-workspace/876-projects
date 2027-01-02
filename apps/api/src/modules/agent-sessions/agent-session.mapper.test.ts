import { describe, expect, it } from 'vitest'
import {
  liveActivity,
  mapSession,
  sessionRunSteps,
  sessionTree,
  titleCandidates,
  UNPLANNED_ACTOR_ID,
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
  it('uses the linked Brief for a sub-agent even when it matches the Run', () => {
    const worker = row({
      sessionTitle: 'Explore sub-agent',
      brief: { id: 'b', title: RUN },
    })
    expect(titleCandidates(worker, [root])[0]).toBe(RUN)
    expect(
      titleCandidates(
        row({
          sessionTitle: 'Self-reported title',
          nativeRef: 'claude-code:session#agent',
          brief: { id: 'b', title: RUN },
        }),
        [root]
      )[0]
    ).toBe(RUN)
  })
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
      }),
      'root'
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

describe('mapSession runtimeSummary', () => {
  it('defaults to source none without events and t3 for a t3 binding', () => {
    const empty = mapSession(root, 'root', 10_000)
    expect(empty.runtimeSummary).toEqual({
      source: 'none',
      observerHealth: null,
      openTurnStartedAt: null,
      currentTool: null,
      filesTouched: { count: null, recent: [] },
      tokens: null,
      lastActivityAt: null,
      waiting: null,
      endClass: null,
    })

    const t3 = mapSession(
      row({
        id: 't3-exec',
        parentExecutionId: null,
        delegationDepth: 0,
        runtimeBinding: {
          provider: 't3',
          authority: 'external',
          harness: null,
          model: null,
          reasoningEffort: null,
          accessMode: null,
          runtimeStatus: 'running',
          heartbeatAt: 250n,
          runtimeUpdatedAt: 240n,
          metadata: null,
        },
      }),
      't3-exec',
      300_000
    )
    expect(t3.runtimeSummary?.source).toBe('t3')
    expect(t3.runtimeSummary?.lastActivityAt).toBe(
      new Date(250 * 1000).toISOString()
    )
  })

  it('maps a rex binding to runtime source rex and keeps its authority', () => {
    const rex = mapSession(
      row({
        id: 'rex-exec',
        parentExecutionId: null,
        delegationDepth: 0,
        runtimeBinding: {
          provider: 'rex',
          authority: 'projects',
          harness: null,
          model: null,
          reasoningEffort: null,
          accessMode: null,
          runtimeStatus: 'running',
          heartbeatAt: 250n,
          runtimeUpdatedAt: 240n,
          metadata: null,
        },
      }),
      'rex-exec',
      300_000
    )
    expect(rex.runtimeSummary?.source).toBe('rex')
    expect(rex.runtime).toMatchObject({
      provider: 'rex',
      authority: 'projects',
    })
  })

  it('fills runtimeSummary from projection, newest open tool, distinct recent files, tokens, and latest activity', () => {
    const sessionRow = row({
      id: 'live',
      parentExecutionId: null,
      delegationDepth: 0,
      lastServerActivityAt: 1500n,
      runtimeBinding: {
        provider: 'daemon',
        authority: 'projects',
        harness: 'claude-code',
        model: null,
        reasoningEffort: null,
        accessMode: 'full',
        runtimeStatus: 'running',
        heartbeatAt: 1800n,
        runtimeUpdatedAt: 1700n,
        metadata: null,
      },
    })
    const manyPaths = Array.from({ length: 12 }, (_, idx) => `src/f${idx}.ts`)
    const mapped = mapSession(sessionRow, 'live', 2_000_000, null, [], null, {
      projection: {
        observerHealth: 'healthy',
        nativeSessionState: 'active',
        currentActivity: 'Running Edit',
        currentActivityAt: 1900n,
        lastRuntimeEventAt: 1950n,
        quotaStateJson: null,
        openTurnStartedAt: 1200n,
        approvalRequestedAt: null,
        approvalDecidedAt: null,
        quotaExhaustedAt: null,
      },
      items: [
        {
          id: 'item-closed',
          kind: 'edit',
          title: 'Edit',
          status: 'completed',
          startedAt: 1300n,
          endedAt: 1310n,
          safeAttributesJson: {
            toolName: 'Edit',
            commandCategory: 'editing',
            filePaths: ['src/f0.ts', 'src/f1.ts'],
          },
          modelCall: null,
        },
        {
          id: 'item-open-older',
          kind: 'command',
          title: 'bash',
          status: 'in_progress',
          startedAt: 1400n,
          endedAt: null,
          safeAttributesJson: { toolName: 'Bash', commandCategory: 'running' },
          modelCall: null,
        },
        {
          id: 'item-open-newer',
          kind: 'tool_call',
          title: 'Grep',
          status: 'in_progress',
          startedAt: 1600n,
          endedAt: null,
          safeAttributesJson: {
            toolName: 'Grep',
            commandCategory: 'searching',
          },
          modelCall: null,
        },
        {
          id: 'item-model-1',
          kind: 'model_call',
          title: 'claude-sonnet',
          status: 'completed',
          startedAt: 1250n,
          endedAt: 1260n,
          safeAttributesJson: {},
          modelCall: { tokensIn: 100, tokensOut: 40, tokensCached: 20 },
        },
        {
          id: 'item-model-2',
          kind: 'model_call',
          title: 'claude-sonnet',
          status: 'completed',
          startedAt: 1500n,
          endedAt: 1510n,
          safeAttributesJson: {},
          modelCall: { tokensIn: 50, tokensOut: 15, tokensCached: null },
        },
      ],
      events: [
        {
          id: 'ev-old',
          kind: 'tool.completed',
          occurredAt: 1310n,
          source: 'native-log',
          safeAttributesJson: {
            provenance: 'transcript',
            filePaths: manyPaths.slice(0, 6),
          },
        },
        {
          id: 'ev-new',
          kind: 'tool.started',
          occurredAt: 1950n,
          source: 'native-log',
          safeAttributesJson: {
            provenance: 'stream',
            filePaths: [...manyPaths.slice(5), 'src/f0.ts'],
          },
        },
      ],
    })

    expect(mapped.runtimeSummary).toEqual({
      source: 'stream',
      observerHealth: 'healthy',
      openTurnStartedAt: new Date(1200 * 1000).toISOString(),
      currentTool: {
        name: 'Grep',
        category: 'searching',
        startedAt: new Date(1600 * 1000).toISOString(),
      },
      filesTouched: {
        count: 12,
        recent: [
          'src/f5.ts',
          'src/f6.ts',
          'src/f7.ts',
          'src/f8.ts',
          'src/f9.ts',
          'src/f10.ts',
          'src/f11.ts',
          'src/f0.ts',
          'src/f1.ts',
          'src/f2.ts',
        ],
      },
      tokens: { in: 150, out: 55, cached: 20 },
      lastActivityAt: new Date(1950 * 1000).toISOString(),
      waiting: null,
      endClass: null,
    })
  })

  it('applies waiting precedence, clears quota after work events, and clears waiting when ended', () => {
    const childOpen = row({
      id: 'child-open',
      parentExecutionId: 'p1',
      finishedAt: null,
      sessionOutcome: null,
    })
    const parentRow = row({
      id: 'p1',
      parentExecutionId: null,
      delegationDepth: 0,
      sessionActivityKind: 'delegating',
      sessionActivityText: 'Waiting for capacity (1st, behind build)',
      sessionActivityAt: 900n,
    })

    // quota wins over approval, host-busy, delegating, input when no later work event exists
    const quota = mapSession(
      parentRow,
      'p1',
      1_000_000,
      null,
      [childOpen],
      null,
      {
        projection: {
          observerHealth: 'healthy',
          nativeSessionState: 'awaiting-input',
          currentActivity: 'Waiting',
          currentActivityAt: 950n,
          lastRuntimeEventAt: 950n,
          quotaStateJson: { reason: 'rate limit' },
          openTurnStartedAt: null,
          approvalRequestedAt: 850n,
          approvalDecidedAt: null,
          quotaExhaustedAt: 800n,
        },
        items: [],
        events: [
          {
            kind: 'observer.heartbeat',
            occurredAt: 960n,
            source: 'process',
            safeAttributesJson: { provenance: 'process' },
          },
        ],
      }
    )
    expect(quota.runtimeSummary?.waiting).toEqual({
      reason: 'quota',
      since: new Date(800 * 1000).toISOString(),
      detail: 'rate limit',
    })

    // Later work event clears quota so approval takes precedence next
    const approval = mapSession(
      parentRow,
      'p1',
      1_000_000,
      null,
      [childOpen],
      null,
      {
        projection: {
          observerHealth: 'healthy',
          nativeSessionState: 'awaiting-input',
          currentActivity: null,
          currentActivityAt: null,
          lastRuntimeEventAt: 950n,
          quotaStateJson: null,
          openTurnStartedAt: null,
          approvalRequestedAt: 850n,
          approvalDecidedAt: null,
          quotaExhaustedAt: 800n,
        },
        items: [
          {
            id: 'app-1',
            kind: 'approval',
            title: 'Bash',
            status: 'in_progress',
            startedAt: 855n,
            endedAt: null,
            safeAttributesJson: {},
          },
        ],
        events: [
          {
            kind: 'tool.started',
            occurredAt: 820n,
            source: 'hook',
            safeAttributesJson: { provenance: 'hook' },
          },
        ],
      }
    )
    expect(approval.runtimeSummary?.waiting).toEqual({
      reason: 'approval',
      since: new Date(855 * 1000).toISOString(),
      detail: 'Bash',
    })

    // Host-busy beats delegating and input
    const hostBusy = mapSession(
      parentRow,
      'p1',
      1_000_000,
      null,
      [childOpen],
      null,
      {
        projection: {
          observerHealth: 'healthy',
          nativeSessionState: 'awaiting-input',
          currentActivity: null,
          currentActivityAt: null,
          lastRuntimeEventAt: 950n,
          quotaStateJson: null,
          openTurnStartedAt: null,
          approvalRequestedAt: null,
          approvalDecidedAt: null,
          quotaExhaustedAt: null,
        },
        items: [],
        events: [],
      }
    )
    expect(hostBusy.runtimeSummary?.waiting).toEqual({
      reason: 'host-busy',
      since: new Date(900 * 1000).toISOString(),
      detail: 'Waiting for capacity (1st, behind build)',
    })

    // Delegating requires an open child; otherwise falls through to input
    const delegatingRow = row({
      id: 'p1',
      parentExecutionId: null,
      delegationDepth: 0,
      sessionActivityKind: 'delegating',
      sessionActivityText: 'Delegating subtask',
      sessionActivityAt: 910n,
    })
    const delegating = mapSession(
      delegatingRow,
      'p1',
      1_000_000,
      null,
      [childOpen],
      null,
      {
        projection: {
          observerHealth: null,
          nativeSessionState: 'awaiting-input',
          currentActivity: 'Needs prompt',
          currentActivityAt: 920n,
          lastRuntimeEventAt: 920n,
          quotaStateJson: null,
          openTurnStartedAt: null,
          approvalRequestedAt: null,
          approvalDecidedAt: null,
          quotaExhaustedAt: null,
        },
        items: [],
        events: [],
      }
    )
    expect(delegating.runtimeSummary?.waiting?.reason).toBe('delegating')

    const inputOnly = mapSession(
      delegatingRow,
      'p1',
      1_000_000,
      null,
      [{ ...childOpen, finishedAt: 915n }],
      null,
      {
        projection: {
          observerHealth: null,
          nativeSessionState: 'awaiting-input',
          currentActivity: 'Needs prompt',
          currentActivityAt: 920n,
          lastRuntimeEventAt: 920n,
          quotaStateJson: null,
          openTurnStartedAt: null,
          approvalRequestedAt: null,
          approvalDecidedAt: null,
          quotaExhaustedAt: null,
        },
        items: [],
        events: [],
      }
    )
    expect(inputOnly.runtimeSummary?.waiting).toEqual({
      reason: 'input',
      since: new Date(920 * 1000).toISOString(),
      detail: 'Needs prompt',
    })

    const ended = mapSession(
      row({
        ...parentRow,
        finishedAt: 990n,
        sessionOutcome: 'failed',
        terminationReason: 'usage-limit: Hit cap',
      }),
      'p1',
      1_000_000,
      null,
      [childOpen],
      null,
      {
        projection: {
          observerHealth: 'healthy',
          nativeSessionState: 'ended',
          currentActivity: null,
          currentActivityAt: null,
          lastRuntimeEventAt: 990n,
          quotaStateJson: null,
          openTurnStartedAt: null,
          approvalRequestedAt: null,
          approvalDecidedAt: null,
          quotaExhaustedAt: 985n,
        },
        items: [],
        events: [],
      }
    )
    expect(ended.runtimeSummary?.waiting).toBeNull()
    expect(ended.runtimeSummary?.endClass).toBe('quota')
  })

  it('derives endClass from session.ended attribute, terminationReason, and sessionOutcome fallback', () => {
    const fromEvent = mapSession(
      row({
        id: 'e1',
        terminationReason: 'crashed: exit 1',
        sessionOutcome: 'failed',
      }),
      'e1',
      10_000,
      null,
      [],
      null,
      {
        projection: null,
        items: [],
        events: [
          {
            kind: 'session.ended',
            occurredAt: 500n,
            source: 'native-log',
            safeAttributesJson: { provenance: 'stream', endClass: 'oom' },
          },
        ],
      }
    )
    expect(fromEvent.runtimeSummary?.endClass).toBe('oom')

    expect(
      mapSession(row({ id: 'e2', terminationReason: 'auth: bad token' }), 'e2')
        .runtimeSummary?.endClass
    ).toBe('auth')
    expect(
      mapSession(
        row({ id: 'e3', terminationReason: 'canceled: user stopped' }),
        'e3'
      ).runtimeSummary?.endClass
    ).toBe('killed')
    expect(
      mapSession(row({ id: 'e4', terminationReason: 'completed: done' }), 'e4')
        .runtimeSummary?.endClass
    ).toBe('ok')
    expect(
      mapSession(row({ id: 'e5', sessionOutcome: 'failed' }), 'e5')
        .runtimeSummary?.endClass
    ).toBe('crash')
  })

  it('clears a stored end class on a later sign of life, and shows an ended session no tool or files', () => {
    const inputs = {
      projection: null,
      items: [
        {
          id: 'edit',
          kind: 'edit',
          title: 'Edit',
          status: 'running',
          startedAt: 400n,
          endedAt: null,
          safeAttributesJson: { filePaths: ['layout.tsx'] },
        },
      ],
      events: [
        {
          kind: 'session.ended',
          occurredAt: 500n,
          source: 'process',
          safeAttributesJson: { endClass: 'killed' },
        },
      ],
    }
    const summary = (over: Record<string, unknown>) =>
      mapSession(row(over), 'e', 10_000, null, [], null, inputs).runtimeSummary

    expect(summary({ lastServerActivityAt: 5_000n })?.endClass).toBeNull()
    expect(summary({ lastServerActivityAt: 510n })?.endClass).toBe('killed')
    expect(
      summary({ finishedAt: 600n, sessionOutcome: 'canceled' })
    ).toMatchObject({
      currentTool: null,
      filesTouched: { count: 1, recent: [] },
    })
  })

  it('keeps observed/MCP-active sessions live when server/MCP activity is fresher than binding heartbeat', () => {
    const serverActive = mapSession(
      row({
        id: 'obs-server',
        startedAt: 9_000n,
        lastServerActivityAt: 10_040n,
        runtimeBinding: {
          provider: 'local',
          authority: 'observed',
          harness: 'claude-code',
          model: 'claude-opus-4-6',
          reasoningEffort: null,
          accessMode: null,
          threadRef: null,
          runRef: null,
          machineId: null,
          pid: null,
          runtimeStatus: 'connected',
          heartbeatAt: 9_000n,
          runtimeUpdatedAt: 9_000n,
          metadata: null,
        },
      }),
      'obs-server',
      10_050_000
    )
    expect(serverActive.state).toBe('active')
    expect(serverActive.processHeartbeatAt).toBe(
      new Date(10_040 * 1000).toISOString()
    )

    const mcpActive = mapSession(
      row({
        id: 'obs-mcp',
        startedAt: 9_000n,
        lastServerActivityAt: 9_000n,
        runtimeBinding: {
          provider: 'local',
          authority: 'observed',
          harness: 'claude-code',
          model: null,
          reasoningEffort: null,
          accessMode: null,
          threadRef: null,
          runRef: null,
          machineId: null,
          pid: null,
          runtimeStatus: 'connected',
          heartbeatAt: 9_000n,
          runtimeUpdatedAt: 9_000n,
          metadata: null,
        },
      }),
      'obs-mcp',
      10_050_000,
      null,
      [],
      null,
      {
        projection: {
          observerHealth: null,
          nativeSessionState: null,
          currentActivity: null,
          currentActivityAt: null,
          lastRuntimeEventAt: null,
          lastMcpActivityAt: 10_045n,
          quotaStateJson: null,
          openTurnStartedAt: null,
          approvalRequestedAt: null,
          approvalDecidedAt: null,
          quotaExhaustedAt: null,
        },
        items: [],
        events: [],
      }
    )
    expect(mcpActive.state).toBe('active')
    expect(mcpActive.processHeartbeatAt).toBe(
      new Date(10_045 * 1000).toISOString()
    )

    const daemonStalled = mapSession(
      row({
        id: 'proj-daemon',
        startedAt: 9_000n,
        lastServerActivityAt: 10_045n,
        runtimeBinding: {
          provider: '876-daemon',
          authority: 'projects',
          harness: 'codex',
          model: null,
          reasoningEffort: null,
          accessMode: null,
          threadRef: null,
          runRef: null,
          machineId: 'mach-1',
          pid: 1234,
          runtimeStatus: 'running',
          heartbeatAt: 9_000n,
          runtimeUpdatedAt: 9_000n,
          metadata: null,
        },
      }),
      'proj-daemon',
      10_050_000
    )
    expect(daemonStalled.state).toBe('stalled')
    expect(daemonStalled.processHeartbeatAt).toBe(
      new Date(9_000 * 1000).toISOString()
    )
  })

  it('keeps children under their live root when an earlier ended root shares the Run and serializes cross-Run task workers', () => {
    const endedOlder = row({
      id: 'root-ended',
      runId: 'shared-run',
      parentExecutionId: null,
      delegationDepth: 0,
      createdAt: 100n,
      startedAt: 100n,
      finishedAt: 200n,
      sessionOutcome: 'completed',
      status: 'completed',
    })
    const liveCurrent = row({
      id: 'root-live',
      runId: 'shared-run',
      parentExecutionId: null,
      delegationDepth: 0,
      createdAt: 300n,
      startedAt: 300n,
      lastServerActivityAt: 310n,
      role: 'orchestrator',
      assignedTasks: [
        {
          id: 'task-1',
          tenantId: 'tenant',
          projectId: 'project',
          issueId: 'issue',
          planId: null,
          goalKey: null,
          parentTaskId: null,
          key: null,
          title: 'Delegate API fix',
          description: '',
          status: 'in-progress',
          position: 0,
          priority: 'none',
          origin: 'projects',
          sourceRef: null,
          createdByUserId: null,
          createdByExecutionId: 'root-live',
          assignedExecutionId: 'root-live',
          blockingReason: null,
          startedAt: 300n,
          completedAt: null,
          canceledAt: null,
          revision: 1,
          createdAt: 300n,
          updatedAt: 300n,
        },
      ],
    })
    const crossRunChild = row({
      id: 'child-cross',
      runId: 'child-run',
      parentExecutionId: 'root-live',
      delegationDepth: 1,
      taskId: 'task-1',
      createdAt: 305n,
      startedAt: 305n,
      lastServerActivityAt: 310n,
      role: 'implementer',
    })

    const roots = sessionTree([endedOlder, liveCurrent, crossRunChild], 315_000)
    expect(roots.map((s) => s.id)).toEqual(['root-live', 'root-ended'])
    const live = roots.find((s) => s.id === 'root-live')!
    expect(live.children?.map((c) => c.id)).toEqual(['child-cross'])
    expect(live.tasks?.[0]?.workerExecutions?.map((w) => w.id)).toEqual([
      'child-cross',
    ])
  })
})

describe('mapSession closed runs (defect H)', () => {
  const open = (runStatus: string, now = Date.now()) =>
    mapSession(
      row({
        id: 'w',
        startedAt: BigInt(Math.floor(now / 1000)),
        lastServerActivityAt: BigInt(Math.floor(now / 1000)),
        run: { ...run, status: runStatus },
      }),
      'root',
      now
    ).state
  it.each(['completed', 'canceled', 'failed'])(
    'never counts an open execution of a %s run as live',
    (status) => {
      expect(open(status)).toBe('ended')
    }
  )
  it('still counts an open execution of an active run', () => {
    expect(open('implementing')).not.toBe('ended')
  })
})

describe('mapSession unplanned no-Issue bucket flag (PROJ-243)', () => {
  it('marks sessions on the standing no-Issue bucket as unplanned and omits it on real Issues', () => {
    const standing = mapSession(
      row({
        id: 'bucket',
        run: {
          ...run,
          issue: {
            ...run.issue,
            creatorActorId: 'agent-sessions:standing',
          },
        },
      }),
      'bucket'
    )
    expect(standing.unplanned).toBe(true)
    expect(standing.issueKey).toBeNull()

    const real = mapSession(
      row({
        id: 'real',
        run: {
          ...run,
          issue: {
            ...run.issue,
            creatorActorId: 'usr_1',
          },
        },
        runtimeBinding: {
          provider: 'local',
          authority: 'observed',
          harness: 'claude-code',
          model: null,
          reasoningEffort: null,
          accessMode: null,
          threadRef: null,
          runRef: null,
          machineId: 'mch_1',
          pid: 1234,
          pidStartTime: '98765',
          runtimeStatus: 'running',
          heartbeatAt: 100n,
          runtimeUpdatedAt: 100n,
          metadata: null,
        },
      }),
      'real'
    )
    expect(real.unplanned).toBeUndefined()
    expect(real.issueKey).toBe('PROJ-60')
    expect(real.runtime?.pidStartTime).toBe('98765')
  })
})

describe('sessionTree on the standing no-Issue Run (PROJ-245)', () => {
  const standingRun = {
    ...run,
    id: 'bucket-run',
    issue: { ...issue, id: 'bucket', creatorActorId: UNPLANNED_ACTOR_ID },
  }
  const orchestrator = (id: string, startedAt: bigint) =>
    row({
      id,
      runId: 'bucket-run',
      run: standingRun,
      parentExecutionId: null,
      delegationDepth: 0,
      role: 'orchestrator',
      startedAt,
      createdAt: startedAt,
    })
  const worker = (id: string, parent: string, startedAt: bigint) =>
    row({
      id,
      runId: 'bucket-run',
      run: standingRun,
      parentExecutionId: parent,
      delegationDepth: 1,
      startedAt,
      createdAt: startedAt,
    })

  it('gives every live session its own root and only its own workers', () => {
    const roots = sessionTree([
      orchestrator('orch-a', 10n),
      orchestrator('orch-b', 20n),
      worker('worker-a', 'orch-a', 30n),
      worker('worker-b', 'orch-b', 40n),
    ])
    expect(roots.map((s) => s.id).sort()).toEqual(['orch-a', 'orch-b'])
    const byId = new Map(roots.map((s) => [s.id, s]))
    expect(byId.get('orch-a')!.children!.map((c) => c.id)).toEqual(['worker-a'])
    expect(byId.get('orch-b')!.children!.map((c) => c.id)).toEqual(['worker-b'])
    expect(byId.get('orch-a')!.parentId).toBeNull()
    expect(byId.get('orch-b')!.parentId).toBeNull()
    expect(byId.get('orch-b')!.children![0]!.rootId).toBe('orch-b')
  })

  it('shows every live top-level session of a real Issue Run on its own', () => {
    const roots = sessionTree([
      row({
        id: 'first',
        parentExecutionId: null,
        delegationDepth: 0,
        startedAt: 1n,
        finishedAt: 5n,
        sessionOutcome: 'canceled',
      }),
      row({
        id: 'second',
        parentExecutionId: null,
        delegationDepth: 0,
        startedAt: 2n,
      }),
      row({
        id: 'third',
        parentExecutionId: null,
        delegationDepth: 0,
        startedAt: 3n,
      }),
      row({
        id: 'worker',
        parentExecutionId: 'third',
        delegationDepth: 1,
        startedAt: 4n,
      }),
    ])
    expect(roots.map((s) => s.id).sort()).toEqual(['first', 'second', 'third'])
    const byId = new Map(roots.map((s) => [s.id, s]))
    expect(byId.get('second')!.children).toEqual([])
    expect(byId.get('third')!.children!.map((c) => c.id)).toEqual(['worker'])
  })
})

describe('liveActivity', () => {
  const waiting = {
    text: 'Waiting for the next prompt',
    kind: 'waiting' as const,
    source: 'harness' as const,
    at: '2026-12-20T15:00:00.000Z',
    title: null,
  }
  const now = Date.parse('2026-12-20T15:11:00.000Z')
  const quiet = {
    currentTool: null,
    workSignalAt: null,
    confirmedAt: null,
    now,
  }

  it('reads activity with no sign within the idle limit as unknown', () => {
    const later = { ...quiet, now: Date.parse('2026-12-20T18:00:00.000Z') }
    expect(liveActivity(waiting, 'stalled', later)).toBeNull()
  })

  it('judges a line by its last confirmation, and by no other signal', () => {
    const later = { ...quiet, now: Date.parse('2026-12-20T18:00:00.000Z') }
    const confirmedAt = '2026-12-20T17:59:00.000Z'
    expect(liveActivity(waiting, 'active', { ...later, confirmedAt })).toEqual(
      waiting
    )
    expect(
      liveActivity({ ...waiting, kind: 'editing' }, 'active', {
        ...later,
        workSignalAt: confirmedAt,
      })
    ).toBeNull()
  })

  it('shows no live activity once the session ended', () => {
    expect(liveActivity(waiting, 'ended', quiet)).toBeNull()
    expect(
      liveActivity(
        { ...waiting, kind: 'editing', text: 'Editing layout.tsx' },
        'ended',
        quiet
      )
    ).toBeNull()
  })

  it("follows a stream-json worker's tool events over an older stored line", () => {
    expect(
      liveActivity(waiting, 'active', {
        currentTool: {
          name: 'Edit',
          category: null,
          startedAt: '2026-12-20T15:05:00.000Z',
        },
        now,
        confirmedAt: null,
        workSignalAt: '2026-12-20T15:05:00.000Z',
      })
    ).toEqual({
      text: 'Editing files',
      kind: 'editing',
      source: 'tool',
      at: '2026-12-20T15:05:00.000Z',
      title: null,
    })
    expect(
      liveActivity(null, 'active', {
        currentTool: {
          name: 'Bash',
          category: 'build',
          startedAt: '2026-12-20T15:05:00.000Z',
        },
        now,
        confirmedAt: null,
        workSignalAt: null,
      })?.kind
    ).toBe('running')
  })

  it('reads a waiting line that later work contradicts as unknown, never waiting', () => {
    expect(
      liveActivity(waiting, 'active', {
        currentTool: null,
        now,
        confirmedAt: null,
        workSignalAt: '2026-12-20T15:10:00.000Z',
      })
    ).toBeNull()
    expect(
      liveActivity(waiting, 'idle', {
        currentTool: null,
        now,
        confirmedAt: null,
        workSignalAt: '2026-12-20T15:00:20.000Z',
      })
    ).toEqual(waiting)
  })
})

describe('sessionRunSteps', () => {
  const steps = [
    { id: 'step-1', status: 'planned' },
    { id: 'step-2', status: 'ready' },
    { id: 'step-3', status: 'completed' },
  ]
  const worker = (extra: Record<string, unknown>) =>
    ({
      parentExecutionId: 'root',
      stepId: null,
      finishedAt: null,
      sessionOutcome: null,
      run: { status: 'implementing', steps },
      ...extra,
    }) as unknown as Parameters<typeof sessionRunSteps>[0]
  const ended = (sessionOutcome: string) => ({
    finishedAt: 10n,
    sessionOutcome,
  })

  it("prefers a worker's own step to its Brief's, running while it is live", () => {
    const brief = { stepId: 'step-2' }
    expect(sessionRunSteps(worker({ brief }), 'brief')).toEqual([
      { id: 'step-2', status: 'running' },
    ])
    expect(
      sessionRunSteps(worker({ brief, stepId: 'step-1' }), 'brief')
    ).toEqual([{ id: 'step-1', status: 'running' }])
  })

  it('completes the step of a completed worker and keeps every other one', () => {
    const status = (extra: Record<string, unknown>) =>
      sessionRunSteps(worker(extra), 'brief')[0]?.status
    expect(status({ stepId: 'step-1', ...ended('completed') })).toBe(
      'completed'
    )
    expect(status({ stepId: 'step-1', ...ended('failed') })).toBe('planned')
    expect(status({ stepId: 'step-3', ...ended('failed') })).toBe('completed')
    expect(
      status({ stepId: 'step-1', run: { status: 'completed', steps } })
    ).toBe('planned')
  })

  it('gives a worker without a Brief no steps and a root the whole plan', () => {
    expect(sessionRunSteps(worker({ stepId: 'step-1' }), null)).toEqual([])
    expect(sessionRunSteps(worker({ parentExecutionId: null }), null)).toBe(
      steps
    )
  })
})
