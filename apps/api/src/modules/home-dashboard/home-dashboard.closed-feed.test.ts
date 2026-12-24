import { describe, expect, it } from 'vitest'
import {
  rollUpCompletedIssues,
  type CompletedClose,
} from './home-dashboard.closed-feed.js'

const project = { id: 'prj_1', key: 'ONE', name: 'One' }
const other = { id: 'prj_2', key: 'TWO', name: 'Two' }
const goal = { id: 'goal_1', key: 'G-1', name: 'Goal one' }
const person = (userId: string) => ({ userId, name: userId, avatar: null })
const model = (key: string) => ({ key, name: key })
const team = (id: string) => ({ id, name: id, icon: null, color: null })

function close(
  id: string,
  completedAt: number,
  overrides: Partial<Omit<CompletedClose, 'issue'>> = {}
): CompletedClose {
  return {
    issue: { id, title: id, identifier: id, completedAt },
    project,
    goal: null,
    team: null,
    person: null,
    runCreator: null,
    model: null,
    ...overrides,
  }
}

function batch(
  prefix: string,
  size: number,
  newestAt: number,
  overrides: Partial<Omit<CompletedClose, 'issue'>> = {}
) {
  return Array.from({ length: size }, (_, index) =>
    close(`${prefix}${index}`, newestAt - index, overrides)
  )
}

const keys = (rows: ReturnType<typeof rollUpCompletedIssues>) =>
  rows.map((row) => row.key)

describe('recently completed rows', () => {
  it('gives one row for one project and model, whoever closed them', () => {
    // Harness is not part of a close, so two harnesses cannot split the group.
    const rows = rollUpCompletedIssues([
      ...batch('a', 8, 3000, { model: model('opus') }),
      ...batch('b', 8, 1000, { model: model('opus'), person: person('usr_1') }),
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      type: 'rollup',
      key: 'project:prj_1',
      goal: null,
      count: 16,
      completedAt: 3000,
      attribution: { modelCount: 1, models: [model('opus')] },
    })
  })

  it('keeps two completions as two issue rows', () => {
    const rows = rollUpCompletedIssues([close('a', 200), close('b', 100)])
    expect(rows.map((row) => [row.type, row.key])).toEqual([
      ['issue', 'issue:a'],
      ['issue', 'issue:b'],
    ])
  })

  it('collapses three completions into one rollup', () => {
    const rows = rollUpCompletedIssues(batch('a', 3, 100))
    expect(rows).toEqual([
      expect.objectContaining({ type: 'rollup', count: 3, completedAt: 100 }),
    ])
  })

  it('groups by goal before project', () => {
    const rows = rollUpCompletedIssues([
      close('a', 300, { goal }),
      close('b', 200, { goal }),
      close('c', 100),
    ])
    expect(keys(rows)).toEqual(['issue:a', 'issue:b', 'issue:c'])

    expect(
      rollUpCompletedIssues([
        ...batch('g', 3, 500, { goal }),
        ...batch('p', 3, 400),
      ]).map((row) => [row.key, row.type === 'rollup' ? row.goal : null])
    ).toEqual([
      ['goal:goal_1', goal],
      ['project:prj_1', null],
    ])
  })

  it('keeps a close with no project and no goal on its own row', () => {
    const rows = rollUpCompletedIssues(batch('a', 3, 100, { project: null }))
    expect(rows.map((row) => row.type)).toEqual(['issue', 'issue', 'issue'])
  })

  it('carries the ten newest issues and the full count', () => {
    const [row] = rollUpCompletedIssues(batch('a', 14, 1000))
    expect(row).toMatchObject({ type: 'rollup', count: 14 })
    if (row?.type !== 'rollup') throw new Error('Expected a rollup.')
    expect(row.issues.map((issue) => issue.id)).toEqual(
      Array.from({ length: 10 }, (_, index) => `a${index}`)
    )
  })

  it('counts a repeated issue once, at its newest time', () => {
    const rows = rollUpCompletedIssues([
      close('a', 100),
      close('b', 200),
      close('a', 300),
    ])
    expect(rows.map((row) => [row.key, row.completedAt])).toEqual([
      ['issue:a', 300],
      ['issue:b', 200],
    ])
  })

  it('does not depend on input order and sorts by time, then key', () => {
    const input = [
      close('a', 500, { goal }),
      close('b', 400, { project: other }),
      close('c', 400),
      close('d', 300, { goal }),
      close('e', 200, { project: null }),
    ]
    const shuffled = [input[3]!, input[1]!, input[4]!, input[0]!, input[2]!]
    expect(rollUpCompletedIssues(shuffled)).toEqual(
      rollUpCompletedIssues(input)
    )
    expect(keys(rollUpCompletedIssues(input))).toEqual([
      'issue:a',
      'issue:b',
      'issue:c',
      'issue:d',
      'issue:e',
    ])
  })

  it('takes the five newest rows after grouping every close', () => {
    const scope = (id: string) => ({ id, key: id, name: id })
    const rows = rollUpCompletedIssues([
      ...['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, index) =>
        close(id, 1000 - index, { project: scope(id) })
      ),
      close('late-1', 2, { project: scope('p1') }),
      close('late-2', 1, { project: scope('p1') }),
    ])
    expect(keys(rows)).toEqual([
      'project:p1',
      'issue:p2',
      'issue:p3',
      'issue:p4',
      'issue:p5',
    ])
  })
})

describe('row attribution', () => {
  it('lists closing people before Run creators, each once, three at most', () => {
    const [row] = rollUpCompletedIssues([
      close('a', 500, { runCreator: person('creator') }),
      close('b', 400, { person: person('closer-1') }),
      close('c', 300, { person: person('closer-2') }),
      close('d', 200, {
        person: person('closer-1'),
        runCreator: person('closer-2'),
      }),
    ])
    expect(row?.attribution.people.map((entry) => entry.userId)).toEqual([
      'closer-1',
      'closer-2',
      'creator',
    ])
    expect(row?.attribution.peopleCount).toBe(3)
  })

  it('counts every distinct model and shows the three newest', () => {
    const [row] = rollUpCompletedIssues(
      ['a', 'b', 'a', 'c', 'd'].map((key, index) =>
        close(`i${index}`, 100 - index, { model: model(key) })
      )
    )
    expect(row?.attribution.models.map((entry) => entry.key)).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(row?.attribution.modelCount).toBe(4)
  })

  it('names a team only when every close shares it', () => {
    const shared = rollUpCompletedIssues(
      batch('a', 3, 100, { team: team('t') })
    )
    expect(shared[0]?.attribution).toMatchObject({
      team: team('t'),
      teamCount: 1,
    })

    const partial = rollUpCompletedIssues([
      close('a', 300, { team: team('t') }),
      close('b', 200, { team: team('t') }),
      close('c', 100),
    ])
    expect(partial[0]?.attribution).toMatchObject({ team: null, teamCount: 1 })

    const several = rollUpCompletedIssues([
      close('a', 300, { team: team('t') }),
      close('b', 200, { team: team('u') }),
      close('c', 100, { team: team('u') }),
    ])
    expect(several[0]?.attribution).toMatchObject({ team: null, teamCount: 2 })
  })
})
