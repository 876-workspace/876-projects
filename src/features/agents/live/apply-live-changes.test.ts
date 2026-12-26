import { describe, expect, it } from 'vitest'
import type { LiveAgentRecord, LiveDeleted } from '@876/projects/contracts'
import { applyLiveChanges } from './apply-live-changes'

const agent = (
  id: string,
  state: LiveAgentRecord['state'],
  startedAt: number | null,
  extra: Partial<LiveAgentRecord> = {}
) =>
  ({
    object: 'live.agent',
    id,
    title: id,
    state,
    started_at: startedAt,
    queue: state === 'queued' ? { reason: null, since: 50 } : null,
    ...extra,
  }) as LiveAgentRecord

const gone = (
  id: string,
  object: LiveDeleted['object'] = 'live.agent'
): LiveDeleted => ({ object, id, deleted: true })

type Changes = Parameters<typeof applyLiveChanges>[1]

const todos = { object: 'list', url: '', has_more: false, data: [] } as const
const held = [
  agent('a', 'running', 100, { todos: { ...todos, data: [] } }),
  agent('b', 'finished', 90),
]

describe('applyLiveChanges', () => {
  it.each<[string, Changes, string[]]>([
    ['replaces a known record', [agent('b', 'failed', 90)], ['a', 'b']],
    ['adds a new record', [agent('c', 'running', 200)], ['c', 'a', 'b']],
    ['removes a deleted record', [gone('a')], ['b']],
  ])('%s', (_name, changes, ids) => {
    const next = applyLiveChanges(held, changes, 'live.agent')
    expect(next.map((record) => record.id)).toEqual(ids)
  })

  it('drops the expanded lists of a replaced record', () => {
    const [first] = applyLiveChanges(
      held,
      [agent('a', 'running', 100)],
      'live.agent'
    )
    expect(first).not.toHaveProperty('todos')
  })

  it.each<[string, Changes]>([
    ['nothing', []],
    ['an unknown deletion', [gone('z')]],
    ['a deletion of another kind', [gone('a', 'live.orchestrator')]],
    [
      'a record of another kind',
      [{ ...held[1]!, object: 'live.orchestrator' } as unknown as LiveDeleted],
    ],
    ['a record sent again as it was', [agent('b', 'finished', 90)]],
  ])('returns the same list for %s', (_name, changes) => {
    expect(applyLiveChanges(held, changes, 'live.agent')).toBe(held)
  })

  it('moves a queued agent among the running ones when it starts', () => {
    const list = [
      agent('new', 'running', 300),
      agent('old', 'running', 100),
      agent('waiting', 'queued', null),
      agent('broken', 'failed', 400),
    ]
    const next = applyLiveChanges(
      list,
      [agent('waiting', 'running', 200)],
      'live.agent'
    )
    expect(next.map((record) => record.id)).toEqual([
      'new',
      'waiting',
      'old',
      'broken',
    ])
  })
})
