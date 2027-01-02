import { describe, expect, it } from 'vitest'

import {
  normalizeTodos,
  todosFingerprint,
  type ReportedTodo,
} from './session-states.js'

const todo = (
  key: string,
  title: string,
  status: ReportedTodo['status'] = 'pending'
): ReportedTodo => ({ key, title, status })

describe('session states', () => {
  it('normalizes titles without splitting a pair, and drops empty ones', () => {
    const long = `${'a'.repeat(299)}\u{1F600} tail`
    const spaced = `${'b'.repeat(299)} tail`

    const once = normalizeTodos([
      todo('1', '  Read \t the   plan \n'),
      todo('2', long),
      todo('3', '   '),
      todo('4', spaced),
    ])

    expect(once).toEqual([
      todo('1', 'Read the plan'),
      todo('2', 'a'.repeat(299)),
      todo('4', 'b'.repeat(299)),
    ])
    // The server normalizes what the machine already normalized.
    expect(normalizeTodos(once)).toEqual(once)
  })

  it('gives one fingerprint for one list and another for another status', async () => {
    const list = [todo('1', 'Read the plan'), todo('2', 'Write the reader')]
    const first = await todosFingerprint(list)

    // Written out, so a change of the form the two sides agreed on is seen.
    expect(first).toBe(
      'ecf98af95dbb79891a8bcbc2208679b4584a89aa4d1b89e97a58dc5978ae70c5'
    )
    expect(await todosFingerprint(structuredClone(list))).toBe(first)
    expect(
      await todosFingerprint([list[0]!, { ...list[1]!, status: 'done' }])
    ).not.toBe(first)
  })
})
