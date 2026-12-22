import { describe, expect, it } from 'vitest'
import { rollUpClosedIssues } from './home-dashboard.closed-feed.js'

const project = { id: 'prj_1', key: 'ONE', name: 'One' }
const person = {
  kind: 'person' as const,
  userId: 'usr_1',
  name: 'Jo',
  avatar: null,
}
const agent = {
  kind: 'agent' as const,
  model: { key: 'model-1', name: 'Model' },
  harness: null,
}
function close(
  id: string,
  completedAt: number,
  actor: typeof person | typeof agent | null = person,
  scope = project
) {
  return {
    issue: { id, title: id, identifier: id, completedAt },
    actor,
    project: scope,
  }
}
const invoice = { id: 'prj_2', key: 'INV', name: 'Invoice' }

function batch(
  prefix: string,
  size: number,
  newestAt: number,
  scope = project
) {
  return Array.from({ length: size }, (_, index) =>
    close(`${prefix}${index}`, newestAt - index, agent, scope)
  )
}

function counts(rows: ReturnType<typeof rollUpClosedIssues>) {
  return rows.map((row) => [row.project?.id, row.count])
}

describe('recently completed rollups', () => {
  it('joins one closer and project across closes in another project', () => {
    const result = rollUpClosedIssues([
      ...batch('a', 9, 3000),
      ...batch('b', 2, 2000, invoice),
      ...batch('c', 11, 1000),
    ])
    expect(counts(result)).toEqual([
      ['prj_1', 20],
      ['prj_2', 2],
    ])
  })

  it('joins the same model and project hours apart', () => {
    const result = rollUpClosedIssues([
      close('a', 80000, agent),
      close('b', 100, agent),
    ])
    expect(result).toEqual([
      expect.objectContaining({ kind: 'group', count: 2, completedAt: 80000 }),
    ])
    expect(result[0]?.issues.map((issue) => issue.id)).toEqual(['a', 'b'])
  })

  it('counts a repeated issue once, at its newest time', () => {
    const result = rollUpClosedIssues([
      close('a', 100, agent),
      close('b', 200, agent),
      close('a', 300, agent),
    ])
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ count: 2, completedAt: 300 })
    expect(
      result[0]?.issues.map((issue) => [issue.id, issue.completedAt])
    ).toEqual([
      ['a', 300],
      ['b', 200],
    ])
  })

  it('deduplicates two overlapping batches', () => {
    const result = rollUpClosedIssues([
      ...batch('a', 5, 1000),
      ...batch('a', 3, 1000),
      ...batch('b', 2, 900),
    ])
    expect(result).toHaveLength(1)
    expect(result[0]?.count).toBe(7)
    expect(result[0]?.issues).toHaveLength(7)
  })

  it('keeps models and harnesses apart', () => {
    const otherModel = {
      ...agent,
      model: { key: 'model-2', name: 'Other' },
    }
    const harnessed = {
      ...agent,
      harness: { key: 'codex-cli', name: 'Codex' },
    }
    const otherHarness = {
      ...agent,
      harness: { key: 'claude-code', name: 'Claude Code' },
    }
    const result = rollUpClosedIssues(
      [agent, otherModel, harnessed, otherHarness].map((actor, index) => ({
        ...close(`i${index}`, 100 - index),
        actor,
      }))
    )
    expect(result.map((row) => row.count)).toEqual([1, 1, 1, 1])
  })

  it('does not depend on input order', () => {
    const input = [
      close('a', 500, agent),
      close('b', 400, agent, invoice),
      close('c', 400, person),
      close('d', 300, agent),
      close('e', 200, null),
    ]
    const shuffled = [input[3]!, input[1]!, input[4]!, input[0]!, input[2]!]
    const expected = rollUpClosedIssues(input)
    expect(rollUpClosedIssues(shuffled)).toEqual(expected)
    expect(rollUpClosedIssues(shuffled)).toEqual(expected)
    // Equal times break the tie by issue id, descending, as the SQL does.
    expect(expected.map((row) => row.issues[0]?.id)).toEqual([
      'a',
      'c',
      'b',
      'e',
    ])
  })

  it('takes the five newest groups after grouping every close', () => {
    const scope = (id: string) => ({ id, key: id, name: id })
    const result = rollUpClosedIssues([
      ...['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, index) =>
        close(id, 1000 - index, agent, scope(id))
      ),
      close('late', 1, agent, scope('p1')),
    ])
    expect(counts(result)).toEqual([
      ['p1', 2],
      ['p2', 1],
      ['p3', 1],
      ['p4', 1],
      ['p5', 1],
    ])
  })

  it('keeps unknown closers and missing projects as single rows', () => {
    const result = rollUpClosedIssues([
      close('a', 400, null),
      close('b', 300, null),
      { ...close('c', 200), project: null },
      { ...close('d', 100), project: null },
    ])
    expect(result.map((row) => [row.kind, row.count])).toEqual([
      ['issue', 1],
      ['issue', 1],
      ['issue', 1],
      ['issue', 1],
    ])
  })
})
