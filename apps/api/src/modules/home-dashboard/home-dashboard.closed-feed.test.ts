import { describe, expect, it } from 'vitest'
import {
  composeCompletedRows,
  goalRow,
  releaseRow,
  rollUpCompletedIssues,
  selectRows,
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

const completedGoal = (
  id: string,
  completedAt: number,
  closes: CompletedClose[] = []
) =>
  goalRow(
    {
      ref: { id, key: id, name: id },
      completedAt,
      project,
      team: null,
    },
    closes
  )

const release = (id: string, completedAt: number) =>
  releaseRow({
    id,
    name: id,
    version: '1.0.0',
    completedAt,
    project,
    person: person('usr_1'),
  })

describe('goal and release rows', () => {
  it('replaces a completed goal’s issue rows and rollup', () => {
    const rows = composeCompletedRows(
      [
        ...batch('g', 16, 3000, { goal }),
        close('other', 100, { project: other }),
      ],
      [completedGoal(goal.id, 3100)]
    )

    expect(keys(rows)).toEqual(['goal-completed:goal_1', 'issue:other'])
  })

  it('leaves the issues of a goal that is not completed', () => {
    const rows = composeCompletedRows(batch('g', 3, 3000, { goal }), [
      completedGoal('goal_2', 100),
    ])

    expect(keys(rows)).toEqual(['goal:goal_1', 'goal-completed:goal_2'])
  })

  it('counts a goal’s issues and names who closed them', () => {
    const row = completedGoal(goal.id, 3000, [
      close('a', 100, { model: model('opus') }),
      close('b', 200, { person: person('usr_2') }),
    ])

    expect(row).toMatchObject({
      type: 'goal',
      issueCount: 2,
      completedAt: 3000,
      attribution: {
        people: [person('usr_2')],
        models: [model('opus')],
        team: null,
        teamCount: 0,
      },
    })
  })

  const projects = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      batch(`p${index}_`, 3, 1000 - index * 10, {
        project: { id: `p${index}`, key: `P${index}`, name: `P${index}` },
      })
    ).flat()

  it('lets two highlights lead, then three work rows, newest first', () => {
    const rows = composeCompletedRows(projects(10), [
      completedGoal('old', 10),
      completedGoal('newer', 995),
      completedGoal('oldest', 5),
      release('r', 2000),
    ])

    expect(keys(rows)).toEqual([
      'release:r',
      'project:p0',
      'goal-completed:newer',
      'project:p1',
      'project:p2',
    ])
  })

  const goalBatch = (id: string, newestAt: number) =>
    batch(`${id}_`, 3, newestAt, { goal: { id, key: id, name: id } })

  it('keeps the issues of a goal the card has no place for', () => {
    const rows = composeCompletedRows(
      [
        ...goalBatch('g1', 3000),
        ...goalBatch('g2', 2900),
        ...goalBatch('g3', 2800),
        ...projects(8),
      ],
      [
        completedGoal('g1', 3100),
        completedGoal('g2', 3050),
        completedGoal('g3', 2850),
      ]
    )

    expect(keys(rows)).toEqual([
      'goal-completed:g1',
      'goal-completed:g2',
      'goal:g3',
      'project:p0',
      'project:p1',
    ])
  })

  it('absorbs every goal whose row finds a place', () => {
    const rows = composeCompletedRows(
      [
        ...goalBatch('g1', 3000),
        ...goalBatch('g2', 2900),
        ...goalBatch('g3', 2800),
        close('other', 100, { project: other }),
      ],
      [
        completedGoal('g1', 3100),
        completedGoal('g2', 3050),
        completedGoal('g3', 2850),
      ]
    )

    expect(keys(rows)).toEqual([
      'goal-completed:g1',
      'goal-completed:g2',
      'goal-completed:g3',
      'issue:other',
    ])
  })

  it('keeps absorbing while each absorbed goal frees another place', () => {
    const ids = ['g1', 'g2', 'g3', 'g4']
    const rows = composeCompletedRows(
      ids.flatMap((id, index) => goalBatch(id, 3000 - index * 100)),
      ids.map((id, index) => completedGoal(id, 3100 - index * 100))
    )

    expect(keys(rows)).toEqual(ids.map((id) => `goal-completed:${id}`))
  })

  it('fills places the work leaves empty with more highlights', () => {
    const highlights = [5, 4, 3, 2, 1].map((at) => release(`r${at}`, at))

    expect(keys(selectRows([], highlights))).toEqual([
      'release:r5',
      'release:r4',
      'release:r3',
      'release:r2',
      'release:r1',
    ])
    const work = rollUpCompletedIssues([close('a', 100), close('b', 99)])
    expect(keys(selectRows(work, highlights))).toEqual([
      'issue:a',
      'issue:b',
      'release:r5',
      'release:r4',
      'release:r3',
    ])
  })

  it('gives all five places to work when nothing else completed', () => {
    const work = rollUpCompletedIssues(projects(8))

    expect(selectRows(work, [])).toEqual(work)
  })
})
