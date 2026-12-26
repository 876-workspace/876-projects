import { describe, expect, it } from 'vitest'
import {
  formatLiveAgents,
  formatLiveChanges,
  formatLiveOrchestrators,
  formatLiveTodos,
} from './live-text.js'
import type {
  LiveAgentRecord,
  LiveList,
  LiveOrchestrator,
  LiveTodo,
} from './types/live-records.js'

const id = (n: number) =>
  `agex_01a2b269f3317353a3f33197e2a5770${n.toString(16)}`
const list = <T>(data: T[], has_more = false) =>
  ({ object: 'list', url: '/live', has_more, data }) as LiveList<T>
const counts = (extra: Partial<LiveOrchestrator['agent_counts']> = {}) => ({
  queued: 0,
  running: 0,
  finished: 0,
  failed: 0,
  total: 0,
  ...extra,
})

const session = {
  title: 'Merge the finished My Work and command line work',
  state: 'running',
  health: 'active',
  outcome: null,
  stage: 'implementing',
  project: 'prj_1',
  run: 'imprun_1',
  user: null,
  harness: 'claude-code',
  model: 'claude-opus-5-6',
  effort: 'low',
  account: 'claude3',
  machine: 'mach_1',
  agent_counts: counts(),
  todo_counts: { done: 0, total: 0 },
  current_todo: null,
  activity: null,
  started_at: 1,
  last_active_at: 1,
  ended_at: null,
} as const

const orchestrator = (
  n: number,
  extra: Partial<LiveOrchestrator> = {}
): LiveOrchestrator => ({
  ...session,
  object: 'live.orchestrator',
  id: id(n),
  goal: null,
  issues: ['iss_1'],
  issue_keys: ['PROJ-1356'],
  ...extra,
})
const agent = (
  n: number,
  extra: Partial<LiveAgentRecord> = {}
): LiveAgentRecord => ({
  ...session,
  object: 'live.agent',
  id: id(n),
  parent: id(0),
  orchestrator: id(0),
  issue: null,
  issue_key: 'PROJ-1357',
  brief: null,
  role: null,
  queue: null,
  report: null,
  ...extra,
})

describe('live text', () => {
  it('prints the six orchestrators of the example within 1,500 characters', () => {
    const example = [0, 1, 2, 3, 4, 5].map((n) =>
      orchestrator(n, {
        health: n === 0 ? 'idle' : 'active',
        agent_counts: counts({
          running: 5,
          queued: 10,
          finished: 20,
          total: 35,
        }),
        todo_counts: { done: 3, total: 7 },
        current_todo: { id: 'task_4', title: 'Review the short reads' },
      })
    )

    const text = formatLiveOrchestrators(list(example))

    expect(text.split('\n')[0]).toBe(
      `${id(0)} running idle PROJ-1356 Merge the finished My Work and command line work [claude-code, claude-opus-5-6, low, claude3] agents 5 running, 10 queued, 20 finished; todos 3/7 Review the short reads`
    )
    expect(text.split('\n')).toHaveLength(6)
    expect(text.length).toBeLessThanOrEqual(1_500)
  })

  it('prints a queued agent with its reason, without empty parts', () => {
    const queued = agent(1, {
      state: 'queued',
      health: null,
      title: 'Size check',
      harness: null,
      model: null,
      effort: null,
      account: null,
      queue: { reason: 'MACHINE_AT_CAPACITY', since: 1 },
    })

    expect(formatLiveAgents(list([queued]))).toBe(
      `${id(1)} queued PROJ-1357 Size check [MACHINE_AT_CAPACITY]`
    )
  })

  it('names the parent of an agent under another agent and cuts its texts to one line', () => {
    const text = formatLiveAgents(
      list([
        agent(2, {
          parent: id(1),
          title: `Write\nthe ${'long '.repeat(20)}title`,
          todo_counts: { done: 0, total: 2 },
          current_todo: { id: 'task_1', title: 'a'.repeat(80) },
        }),
      ])
    )

    expect(text).not.toContain('\n')
    expect(text).toContain(`Write the ${'long '.repeat(7)}lo… [`)
    expect(text).toContain(`todos 0/2 ${'a'.repeat(35)}… under ${id(1)}`)
  })

  it('marks each todo and says where to continue when there is more', () => {
    const todo = (position: number, status: LiveTodo['status']): LiveTodo => ({
      object: 'live.todo',
      id: `task_${position}`,
      agent: id(1),
      title: `Step ${position}`,
      status,
      done: status === 'done',
      position,
      started_at: null,
      completed_at: null,
      updated_at: 1,
    })

    expect(
      formatLiveTodos(
        list(
          [
            todo(1, 'done'),
            todo(2, 'in_progress'),
            todo(3, 'pending'),
            todo(4, 'skipped'),
          ],
          true
        )
      )
    ).toBe(
      '[x] Step 1\n[>] Step 2\n[ ] Step 3\n[-] Step 4\nMore: continue after task_4.'
    )
  })

  it('prints changed records and records that left, and sends a reader past the limit back to the list', () => {
    const text = formatLiveChanges({
      ...list(
        [
          agent(1),
          { object: 'live.agent' as const, id: id(2), deleted: true as const },
        ],
        true
      ),
      cursor: null,
    })

    expect(text.split('\n').slice(1)).toEqual([
      `${id(2)} gone`,
      'More changed than the limit: read the list again.',
    ])
  })

  it('says so when a list is empty', () => {
    expect(formatLiveOrchestrators(list([]))).toBe('No agents running.')
    expect(formatLiveAgents(list([]))).toBe('No agents.')
    expect(formatLiveTodos(list([]))).toBe('No todos.')
    expect(formatLiveChanges({ ...list([]), cursor: 'lc_1' })).toBe(
      'Nothing changed.'
    )
  })
})
