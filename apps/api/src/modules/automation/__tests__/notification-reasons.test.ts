import { describe, expect, it } from 'vitest'

import { NOTIFICATION_KINDS } from '../notification-preferences.schemas.js'
import {
  NEEDS_ACTION_REASONS,
  NOTIFICATION_REASONS,
  notificationState,
  reasonForKind,
  snoozeElapsed,
} from '../notification-reasons.js'

describe('reasonForKind', () => {
  it('maps every kind a producer creates to one known reason', () => {
    for (const kind of NOTIFICATION_KINDS)
      expect(NOTIFICATION_REASONS).toContain(reasonForKind(kind))
  })

  it('maps the agent kinds to the agent reasons', () => {
    expect(reasonForKind('agent.needs-input')).toBe('agent-needs-you')
    expect(reasonForKind('agent.needs-approval')).toBe('agent-needs-you')
    expect(reasonForKind('agent.failed')).toBe('agent-failed')
    expect(reasonForKind('agent.stale')).toBe('agent-failed')
    expect(reasonForKind('agent.ready-for-review')).toBe('agent-review')
  })

  it('maps the older kinds the way the migration backfill does', () => {
    expect(reasonForKind('mention')).toBe('mention')
    expect(reasonForKind('code.review-requested')).toBe('review-requested')
    expect(reasonForKind('automation')).toBe('automation')
    expect(reasonForKind('triage')).toBe('triage')
    expect(reasonForKind('daily_review')).toBe('system')
  })

  it('files an unknown kind under system', () => {
    expect(reasonForKind('something-new')).toBe('system')
  })

  it('treats agent, review and decision reasons as needing action', () => {
    expect(NEEDS_ACTION_REASONS).toEqual([
      'agent-needs-you',
      'review-requested',
      'decision-waiting',
    ])
  })
})

describe('notificationState', () => {
  const none = { archivedAt: null, snoozedUntil: null }

  it('is done once archived, whatever else is set', () => {
    expect(notificationState({ archivedAt: 5n, snoozedUntil: 900n }, 100)).toBe(
      'done'
    )
  })

  it('is snoozed until the time passes, then back in the inbox', () => {
    expect(notificationState({ archivedAt: null, snoozedUntil: 200n }, 100)).toBe(
      'snoozed'
    )
    expect(notificationState({ archivedAt: null, snoozedUntil: 200n }, 200)).toBe(
      'inbox'
    )
    expect(notificationState(none, 100)).toBe('inbox')
  })

  it('reports an elapsed snooze so the item reads as unread', () => {
    expect(snoozeElapsed({ snoozedUntil: 100n }, 100)).toBe(true)
    expect(snoozeElapsed({ snoozedUntil: 101n }, 100)).toBe(false)
    expect(snoozeElapsed({ snoozedUntil: null }, 100)).toBe(false)
  })
})
