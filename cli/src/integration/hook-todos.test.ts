import { describe, expect, it } from 'vitest'

import { todoReminder } from './hook-todos.js'

const now = 10_000_000
const ago = (minutes: number) => now - minutes * 60_000
const noList = { list: null }
const item = (title: string, status: string) => ({ title, status })
const empty =
  '876: this session has no todo list yet. Call projects_session with action update and tasks, one item per step, with one in_progress.'
const stale = (minutes: number, current: string) =>
  `876: your todo list was last updated ${minutes} minutes ago and shows "${current}" as current. If you have moved on, call projects_session with action update and the whole tasks list.`

describe('todoReminder', () => {
  it('starts the clock at the first tool use', () => {
    expect(todoReminder(undefined, noList, now)).toEqual({
      next: { at: now, sent: false },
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
    const previous = { at: ago(40), sent: false, remindedAt: ago(20) }
    expect(todoReminder(previous, { list }, now)).toEqual({
      next: { at: now, sent: true, ...(current ? { current } : {}) },
      text: null,
    })
  })

  it('treats an empty list as none', () => {
    const previous = { at: ago(40), sent: true, current: 'A' }
    expect(todoReminder(previous, { list: [] }, now)).toEqual({
      next: { at: now, sent: false },
      text: null,
    })
  })

  it.each([
    ['is young', { at: ago(14), sent: true, current: 'A' }],
    [
      'was reminded less than 15 minutes ago',
      { at: ago(40), sent: true, current: 'A', remindedAt: ago(14) },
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
    ['no list was sent', { at: ago(15), sent: false }],
    ['the list has no open item', { at: ago(15), sent: true }],
  ])('asks for a list when %s', (_name, previous) => {
    expect(todoReminder(previous, noList, now).text).toBe(empty)
  })
})
