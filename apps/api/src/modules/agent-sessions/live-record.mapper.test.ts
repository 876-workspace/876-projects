import { LIVE_SIZES, LIVE_TEXT } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import {
  agentRecord,
  liveState,
  liveTodo,
  orchestratorRecord,
  type RecordSource,
  type StateColumns,
} from './live-record.mapper.js'
import type { RecordIssue, RecordSession } from './live-record.repository.js'

const NOW = 1_800_000_000
const open: StateColumns = {
  sessionOutcome: null,
  status: 'running',
  finishedAt: null,
  runStatus: 'implementing',
  runtimeStatus: 'running',
}

/** An id of real length: a prefix and 32 characters. */
const id = (prefix: string, digit = 'a') => `${prefix}_${digit.repeat(32)}`
const long = 'word '.repeat(200).trim()

function session(extra: Partial<RecordSession> = {}): RecordSession {
  return {
    id: id('agex'),
    runId: id('imprun'),
    parentExecutionId: null,
    briefId: null,
    assignedIssueId: null,
    status: 'running',
    role: 'orchestrator',
    nativeRef: null,
    sessionTitle: 'Merge the finished My Work and command line work',
    sessionStage: 'reviewing',
    sessionOutcome: null,
    sessionActivityText: null,
    sessionActivityKind: null,
    sessionActivitySource: null,
    sessionActivityAt: null,
    activityConfirmedAt: null,
    identitySources: null,
    harnessKey: 'claude-code',
    modelKey: null,
    rawModelIdentifier: 'claude-opus-5-6',
    reasoningEffort: null,
    rawReasoningEffort: 'low',
    createdAt: BigInt(NOW - 9_000),
    startedAt: BigInt(NOW - 9_000),
    finishedAt: null,
    lastServerActivityAt: BigInt(NOW - 5),
    lastMcpActivityAt: null,
    lastRuntimeEventAt: null,
    runTitle: 'Run',
    runStatus: 'implementing',
    runIssueId: id('iss', '1'),
    briefTitle: null,
    taskTitle: null,
    parentTitle: null,
    parentRunTitle: null,
    binding: {
      authority: 'observed',
      harness: null,
      model: null,
      reasoningEffort: null,
      runtimeStatus: 'running',
      heartbeatAt: BigInt(NOW - 5),
      runtimeUpdatedAt: null,
      machineId: id('mach'),
    },
    tasks: [],
    reportId: null,
    tool: null,
    ...extra,
  }
}

const issue = (digit: string): RecordIssue => ({
  id: id('iss', digit),
  identifier: `PROJ-135${digit}`,
  title: `Issue ${digit}`,
  status: 'in-progress',
  goalId: id('ms', digit),
  creatorActorId: null,
  projectId: id('prj'),
  closed: false,
})

function source(extra: Partial<RecordSource> = {}): RecordSource {
  return {
    id: id('agex'),
    session: session(),
    launch: null,
    state: 'running',
    projectId: id('prj'),
    owner: id('user'),
    account: 'claude3',
    detail: true,
    counts: { queued: 10, running: 5, finished: 20, failed: 0, total: 35 },
    issues: new Map(
      ['1', '2', '3', '4', '5'].map((n) => [id('iss', n), issue(n)])
    ),
    now: NOW * 1000,
    ...extra,
  }
}

describe('liveState', () => {
  it.each([
    ['a failed outcome', { sessionOutcome: 'failed' }, 'failed'],
    ['a handed off outcome', { sessionOutcome: 'handed_off' }, 'finished'],
    ['a cancelled status', { status: 'canceled' }, 'finished'],
    ['a completed status', { status: 'completed' }, 'finished'],
    ['another ended status', { status: 'killed' }, 'failed'],
    ['an end time without an outcome', { finishedAt: 1 }, 'failed'],
    ['a completed Run', { runStatus: 'completed' }, 'finished'],
    ['a canceled Run', { runStatus: 'canceled' }, 'finished'],
    ['a failed Run', { runStatus: 'failed' }, 'failed'],
    ['a queued status', { status: 'queued' }, 'queued'],
    ['a pending runtime', { runtimeStatus: 'pending' }, 'queued'],
    [
      'an exited process with no end recorded',
      { runtimeStatus: 'exited' },
      'running',
    ],
  ])('reads %s', (_case, columns, expected) => {
    expect(liveState({ ...open, ...columns })).toBe(expected)
  })
})

describe('live records', () => {
  it.each([
    ['claude-code', 'none'],
    ['codex', 'none'],
    ['custom', 'unsupported'],
  ])('reports missing lists for %s', (harnessKey, expected) => {
    expect(
      orchestratorRecord(source({ session: session({ harnessKey }) }))
        .todo_state
    ).toBe(expected)
  })
  it('names the entry in progress that was started last', () => {
    const task = (n: string, startedAt: number) => ({
      id: id('itask', n),
      title: `Step ${n}`,
      status: 'in-progress',
      issueId: id('iss', '1'),
      startedAt,
    })
    const record = orchestratorRecord(
      source({
        session: session({ tasks: [task('1', 10), task('2', 20)] }),
      })
    )

    expect(record.current_todo?.title).toBe('Step 2')
  })
  it('shows a running agent whose process exited as stalled', () => {
    const exited = session()
    exited.binding!.runtimeStatus = 'exited'

    const record = orchestratorRecord(source({ session: exited }))

    expect(record).toMatchObject({ state: 'running', health: 'stalled' })
  })

  it('leaves a hidden machine out, and keeps an unknown one as null', () => {
    const hidden = orchestratorRecord(source({ detail: false }))
    const unknown = orchestratorRecord(
      source({ session: session({ binding: null }), account: null })
    )

    expect(hidden).not.toHaveProperty('machine')
    expect(hidden).not.toHaveProperty('account')
    expect(unknown).toMatchObject({ machine: null, account: null })
    expect(orchestratorRecord(source())).toMatchObject({
      machine: id('mach'),
      account: 'claude3',
    })
  })

  it('keeps the longest record of each kind within its size', () => {
    const busy = session({
      sessionTitle: long,
      sessionActivityText: long,
      sessionActivityKind: 'delegating',
      sessionActivitySource: 'tool',
      sessionActivityAt: BigInt(NOW - 3),
      tasks: ['1', '2', '3', '4', '5'].map((n) => ({
        id: id('itask', n),
        title: long,
        status: 'in-progress',
        issueId: id('iss', n),
        startedAt: null,
      })),
    })
    const orchestrator = orchestratorRecord(
      source({
        session: busy,
        cardIssues: ['1', '2', '3', '4', '5'].map((n) => id('iss', n)),
        preview: Array(4).fill({
          state: 'finished',
          harness: 'claude-code',
          model: 'claude-sonnet-5-5',
        }),
      })
    )
    const agent = agentRecord(
      source({
        session: {
          ...busy,
          parentExecutionId: id('agex', 'b'),
          role: 'implementer',
          briefId: id('impbrf'),
          reportId: id('agexrpt'),
        },
        state: 'queued',
        launch: {
          id: id('agex'),
          parentId: id('agex', 'b'),
          runId: id('imprun'),
          issueId: id('iss', '1'),
          briefId: id('impbrf'),
          briefTitle: long,
          machineId: id('mach'),
          reasonCode: 'ACCOUNT_AUTH_REQUIRED',
          reasonDetail: long,
          createdAt: NOW,
          updatedAt: NOW,
          projectId: id('prj'),
          executionStatus: 'queued',
        },
      }),
      { parent: id('agex', 'b'), orchestrator: id('agex', 'c') }
    )
    const todo = liveTodo({
      id: id('itask'),
      agentId: id('agex'),
      title: long,
      status: 'in-progress',
      position: 49,
      startedAt: NOW,
      completedAt: NOW,
      updatedAt: NOW,
    })

    expect(agent.todo_state).toBe('synced')
    expect(orchestrator.issues).toHaveLength(5)
    expect(orchestrator.title).toHaveLength(LIVE_TEXT.title)
    expect(todo.title).toHaveLength(LIVE_TEXT.todoTitle)
    expect(JSON.stringify(orchestrator).length).toBeLessThanOrEqual(
      LIVE_SIZES.orchestrator
    )
    expect(JSON.stringify(agent).length).toBeLessThanOrEqual(LIVE_SIZES.agent)
    expect(JSON.stringify(todo).length).toBeLessThanOrEqual(LIVE_SIZES.todo)
  })
})
