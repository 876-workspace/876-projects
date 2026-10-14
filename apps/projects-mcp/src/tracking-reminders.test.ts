import { describe, expect, it } from 'vitest'
import { trackingReminders } from './tracking-reminders'

describe('recurring tracking reminders', () => {
  it('prompts unbound Issue readers to register and verify native presence', () => {
    const text = trackingReminders('issue_get', false).join('\n')
    expect(text).toContain('Reading an Issue alone does not start tracking')
    expect(text).toContain('Restore existing assignment IDs')
  })
  it('keeps GitHub evidence and agreed completion separate from PR updates', () => {
    const text = trackingReminders('issue_development_link', true).join('\n')
    expect(text).toContain('Server activity is not a Live lease')
    expect(text).toContain(
      'PR creation or update does not automatically complete'
    )
    expect(text).toContain('precise wait')
  })
  it('retains a reminder on ordinary reads without creating artificial work', () => {
    expect(trackingReminders('projects_list', false)).toHaveLength(1)
    expect(trackingReminders('projects_list', false)[0]).toContain(
      'If this tool is part of assigned work'
    )
  })
})
