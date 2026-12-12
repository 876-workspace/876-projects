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
describe('recently completed rollups', () => {
  it('joins adjacent closes with a gap of exactly an hour', () => {
    const result = rollUpClosedIssues([
      close('a', 9100),
      close('b', 5500),
      close('c', 1900),
      close('d', 1, agent),
    ])
    expect(result.map(({ count, kind }) => [count, kind])).toEqual([
      [3, 'group'],
      [1, 'issue'],
    ])
    expect(result[0]?.issues.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(result[0]?.completedAt).toBe(9100)
  })
  it('does not group across unknown actors, other projects, or a gap over an hour', () => {
    const result = rollUpClosedIssues([
      close('a', 13000),
      close('b', 9399),
      close('c', 9300, person, { ...project, id: 'prj_2' }),
      close('d', 9200, null),
      close('e', 9100, null),
    ])
    expect(result.map((x) => x.count)).toEqual([1, 1, 1, 1, 1])
  })
  it('completes the fifth group but does not add a sixth row', () => {
    const result = rollUpClosedIssues([
      close('a', 20000),
      close('b', 16000),
      close('c', 12000),
      close('d', 8000),
      close('e', 4000),
      close('f', 3900),
      close('g', 1),
    ])
    expect(result.map((x) => x.count)).toEqual([1, 1, 1, 1, 2])
  })
})
