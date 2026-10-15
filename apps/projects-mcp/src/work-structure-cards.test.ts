import { describe, expect, it, beforeEach } from 'vitest'
import {
  clearDeliveredCards,
  takeUndeliveredCards,
  withFirstUseCards,
} from './work-structure-cards'

describe('first-use guide cards', () => {
  beforeEach(() => clearDeliveredCards())
  it('isolates different sessions using the same long-lived server', () => {
    expect(takeUndeliveredCards('run_tasks_sync', 'session-a')).toHaveLength(1)
    expect(takeUndeliveredCards('run_tasks_sync', 'session-b')).toHaveLength(1)
    expect(takeUndeliveredCards('run_tasks_sync', 'session-a')).toEqual([])
  })

  it('delivers each card once per session at first relevant use', () => {
    const first = takeUndeliveredCards('development_work_prepare')
    expect(first.map((card) => card.slug)).toEqual([
      'projects/tracking-only',
      'projects/work-structure',
    ])
    expect(first[0]!.body).toMatch(/don't start/)
    expect(takeUndeliveredCards('development_work_prepare')).toEqual([])
  })

  it('references delivered cards by name only across tools', () => {
    takeUndeliveredCards('development_work_prepare')
    expect(takeUndeliveredCards('issue_create')).toEqual([])
    expect(
      takeUndeliveredCards('run_tasks_sync').map((card) => card.slug)
    ).toEqual(['projects/tasks'])
  })

  it('appends nothing when no card is due', () => {
    expect(withFirstUseCards('ok', 'issues_list')).toBe('ok')
    withFirstUseCards('ok', 'run_tasks_create')
    expect(withFirstUseCards('ok', 'run_tasks_sync')).toBe('ok')
  })
})
