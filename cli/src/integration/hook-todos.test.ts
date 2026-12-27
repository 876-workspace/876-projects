import { describe, expect, it } from 'vitest'

import { todoReminder } from './hook-todos.js'

const now = 10_000_000
const ago = (minutes: number) => now - minutes * 60_000
const noList = { list: null }
const item = (title: string, status: string) => ({ title, status })
const task = (
  title: string,
  status: 'pending' | 'in_progress' | 'done' | 'skipped'
) => ({ id: title, title, status })
const empty =
  '876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.'
const stale = (minutes: number, current: string) =>
  `876: your todo list was last updated ${minutes} minutes ago and shows "${current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.`

describe('todoReminder', () => {
  it('waits for ten uses and remembers native tools', () => {
    let clock = todoReminder(
      undefined,
      { ...noList, native: true },
      ago(20)
    ).next
    for (let count = 2; count < 10; count++) {
      const result = todoReminder(clock, noList, now)
      expect(result.text).toBeNull()
      clock = result.next
    }
    expect(todoReminder(clock, noList, now).text).toContain('TaskCreate')
  })

  it('starts the clock at the first tool use', () => {
    expect(todoReminder(undefined, noList, now)).toEqual({
      next: { uses: 1, at: now, sent: false },
      text: null,
    })
  })

  it.each([
    [
      'the item in progress',
      [item('A', 'pending'), item('B', 'in_progress')],
      'B',
    ],
    [
      'else the first pending one',
      [item('A', 'done'), item('B', 'pending')],
      'B',
    ],
    ['else none', [item('A', 'done')], undefined],
  ])('restarts the clock on a list and keeps %s', (_name, list, current) => {
    const previous = { uses: 10, at: ago(40), sent: false, remindedAt: ago(20) }
    expect(todoReminder(previous, { list }, now)).toEqual({
      next: { uses: 10, at: now, sent: true, ...(current ? { current } : {}) },
      text: null,
    })
  })

  it('treats an empty list as none', () => {
    const previous = { uses: 10, at: ago(40), sent: true, current: 'A' }
    expect(todoReminder(previous, { list: [] }, now)).toEqual({
      next: { uses: 10, at: now, sent: false },
      text: null,
    })
  })

  it.each([
    ['is young', { uses: 10, at: ago(14), sent: true, current: 'A' }],
    [
      'was reminded less than 15 minutes ago',
      { uses: 10, at: ago(40), sent: true, current: 'A', remindedAt: ago(14) },
    ],
  ])('leaves a list that %s', (_name, previous) => {
    const result = todoReminder(previous, noList, now)
    expect(result.next).toBe(previous)
    expect(result.text).toBeNull()
  })

  it.each([
    ['for the first time', undefined],
    ['again', ago(15)],
  ])('reminds about an old list %s', (_name, remindedAt) => {
    const previous = {
      uses: 10,
      at: now - 16 * 60_000 - 59_000,
      sent: true,
      current: 'Write tests',
      ...(remindedAt ? { remindedAt } : {}),
    }
    expect(todoReminder(previous, noList, now)).toEqual({
      next: { ...previous, remindedAt: now },
      text: stale(16, 'Write tests'),
    })
  })

  it.each([
    [
      'the first in-progress task',
      [task('A', 'pending'), task('New', 'in_progress')],
      'New',
    ],
    [
      'the first pending task',
      [task('A', 'done'), task('New', 'pending')],
      'New',
    ],
  ])('names %s from the latest tasks', (_name, tasks, current) => {
    const previous = {
      uses: 10,
      at: now - 16 * 60_000 - 59_000,
      sent: true,
      current: 'Old',
    }
    expect(todoReminder(previous, noList, now, tasks)).toEqual({
      next: { ...previous, remindedAt: now },
      text: stale(16, current),
    })
  })

  it('sends no reminder when every task is done', () => {
    const previous = {
      uses: 10,
      at: now - 16 * 60_000 - 59_000,
      sent: true,
      current: 'Old',
    }
    expect(
      todoReminder(previous, noList, now, [
        task('A', 'done'),
        task('B', 'done'),
      ])
    ).toEqual({ next: previous, text: null })
  })

  it('uses the stored title when tasks are empty', () => {
    const previous = {
      uses: 10,
      at: now - 16 * 60_000 - 59_000,
      sent: true,
      current: 'Old',
    }
    expect(todoReminder(previous, noList, now, [])).toEqual({
      next: { ...previous, remindedAt: now },
      text: stale(16, 'Old'),
    })
  })

  it.each([
    ['no list was sent', { uses: 10, at: ago(15), sent: false }],
    ['the list has no open item', { uses: 10, at: ago(15), sent: true }],
  ])('asks for a list when %s', (_name, previous) => {
    expect(todoReminder(previous, noList, now).text).toBe(empty)
  })
})
