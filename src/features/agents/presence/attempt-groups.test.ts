import { describe, expect, it } from 'vitest'
import { linkRelaunches, taskKey } from './attempt-groups'
import { groupRows } from './row-status'
import type { PresenceExecution } from './types'

const TITLES = [
  'Record a navigation timing baseline for Invoice and Console',
  'Add tab pending state and a router cache stale time',
  'Fix list blanking and network-error hangs in the shared list',
  'Add the navigation progress bar and an app-level loading state',
]

function row(over: Partial<PresenceExecution>): PresenceExecution {
  return {
    id: 'w',
    parentId: 'lead',
    depth: 1,
    startedAt: 100,
    finishedAt: null,
    lastActivityAt: 100,
    state: 'live',
    live: true,
    harnessName: 'Codex',
    harnessIconKey: null,
    modelName: 'GPT 6.1 Terra',
    modelIconKey: null,
    title: 'Worker',
    stableTitle: 'Worker',
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'implementer',
    reasoning: 'High',
    currentTask: null,
    ...over,
  }
}

/** A launch that exited at start because its model was not available. */
const failed = (id: string, title: string, startedAt = 100) =>
  row({
    id,
    title,
    stableTitle: title,
    startedAt,
    finishedAt: startedAt + 200,
    state: 'ended',
    live: false,
    outcome: 'failed',
    modelName: 'GPT 6.2 Terra',
    endReason: { reason: 'crashed', detail: 'model not available' },
  })

const running = (id: string, title: string, startedAt = 500) =>
  row({ id, title: 'Editing files', stableTitle: title, startedAt })

describe('taskKey', () => {
  it('prefers the Brief, then the Run task, then the name under one parent', () => {
    const assignment = {
      brief: { id: 'b1', title: 'Brief' },
      task: { id: 't1', title: 'Task' },
    }
    expect(taskKey(row({ assignment }))).toBe('brief:b1')
    expect(taskKey(row({ assignment: { ...assignment, brief: null } }))).toBe(
      'task:t1'
    )
    expect(taskKey(row({ stableTitle: 'Fix the card' }))).toBe(
      'name:lead:fix the card'
    )
    expect(taskKey(row({ title: 'Untitled work', stableTitle: '' }))).toBe(null)
  })
})

describe('linkRelaunches', () => {
  it('shows one card for a task that failed at start and was relaunched', () => {
    const [first, second] = linkRelaunches([
      failed('a1', TITLES[0]!),
      running('a2', TITLES[0]!),
    ])
    expect(first!.supersededBy).toBe('a2')
    expect(second!.supersededBy).toBeNull()
    expect(second!.earlierAttempts?.map((attempt) => attempt.id)).toEqual([
      'a1',
    ])
    const grouped = groupRows([first!, second!], 600)
    expect(grouped.live.map((entry) => entry.id)).toEqual(['a2'])
    expect(grouped.attention).toEqual([])
  })

  it('links an orchestrator relaunch of the same Brief whatever its name', () => {
    const brief = { id: 'b1', title: 'Brief' }
    const rows = linkRelaunches(
      [failed('a1', 'Old name'), running('a2', 'New name')].map((entry) => ({
        ...entry,
        assignment: { brief, task: null },
      }))
    )
    expect(rows[0]!.supersededBy).toBe('a2')
    expect(rows[1]!.earlierAttempts).toHaveLength(1)
  })

  it('folds every earlier attempt onto the newest, oldest first', () => {
    const rows = linkRelaunches([
      failed('a2', TITLES[1]!, 200),
      failed('a1', TITLES[1]!, 100),
      running('a3', TITLES[1]!),
    ])
    expect(rows.find((entry) => entry.id === 'a1')!.supersededBy).toBe('a3')
    expect(rows.find((entry) => entry.id === 'a2')!.supersededBy).toBe('a3')
    expect(
      rows
        .find((entry) => entry.id === 'a3')!
        .earlierAttempts?.map((attempt) => attempt.id)
    ).toEqual(['a1', 'a2'])
  })

  it('makes a relaunch that also failed the one current failure', () => {
    const rows = linkRelaunches([
      failed('a1', TITLES[2]!, 100),
      failed('a2', TITLES[2]!, 400),
    ])
    expect(rows[0]!.supersededBy).toBe('a2')
    expect(rows[1]!.supersededBy).toBeNull()
    expect(rows[1]!.earlierAttempts?.map((attempt) => attempt.id)).toEqual([
      'a1',
    ])
  })

  it('keeps finished work and parallel workers as their own cards', () => {
    const done = row({
      id: 'd1',
      stableTitle: TITLES[3],
      state: 'ended',
      live: false,
      outcome: 'completed',
      finishedAt: 300,
    })
    const parallel = running('p1', TITLES[3]!, 100)
    const rows = linkRelaunches([done, parallel, running('p2', TITLES[3]!)])
    expect(rows.map((entry) => entry.supersededBy ?? null)).toEqual([
      null,
      null,
      null,
    ])
  })

  it('never groups workers of different parents or unnamed workers', () => {
    const rows = linkRelaunches([
      failed('a1', TITLES[0]!),
      { ...running('a2', TITLES[0]!), parentId: 'other-lead' },
      failed('u1', 'Untitled work'),
      running('u2', 'Untitled work'),
    ])
    expect(rows.every((entry) => !entry.supersededBy)).toBe(true)
  })

  it('keeps a link the Run recorded for an attempt without a name', () => {
    const rows = linkRelaunches([
      { ...failed('a1', 'Untitled work'), supersededBy: 'a2' },
      running('a2', 'Another name'),
    ])
    expect(rows[0]!.supersededBy).toBe('a2')
    expect(rows[1]!.earlierAttempts?.map((attempt) => attempt.id)).toEqual([
      'a1',
    ])
  })
})

describe('only real relaunches fold', () => {
  it('does not take other work on the same Issue for an attempt', () => {
    const [first, second] = linkRelaunches([
      { ...failed('a', 'Review the launch rules'), supersededBy: 'b' },
      running('b', 'Review the time limits'),
    ])
    expect(first!.supersededBy).toBeNull()
    expect(second!.earlierAttempts).toBeUndefined()
  })

  it('drops a link the Run recorded to an unnamed agent in another role', () => {
    const [first, second] = linkRelaunches([
      {
        ...failed('a', 'Review the launch rules'),
        role: 'reviewer',
        supersededBy: 'b',
      },
      running('b', 'Untitled work'),
    ])
    expect(first!.supersededBy).toBeNull()
    expect(second!.earlierAttempts).toBeUndefined()
  })

  it('keeps a worker in another role on the same task as its own row', () => {
    const reviewer = { ...failed('rev', 'Review the API'), role: 'reviewer' }
    const implementer = running('impl', 'Review the API')
    const [r, i] = linkRelaunches([reviewer, implementer])
    expect(r!.supersededBy ?? null).toBeNull()
    expect(i!.earlierAttempts).toBeUndefined()
  })

  it('does not fold an attempt into one that started before it ended', () => {
    const first = failed('a', 'Build the API', 100)
    const overlapping = running('b', 'Build the API', 200)
    const [a] = linkRelaunches([first, overlapping])
    expect(a!.supersededBy ?? null).toBeNull()
  })
})
