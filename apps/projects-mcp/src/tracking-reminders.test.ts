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
    expect(text).toContain('A PR alone does not complete')
    expect(text).toContain('verified real GitHub Issue')
  })
  it('includes Tasks on every attributed tool, within the continuation budget', () => {
    for (const name of [
      'projects_list',
      'guidance_get',
      'execution_context',
      'verification_update',
    ]) {
      const text = trackingReminders(name, true).join('\n')
      expect(text).toContain('Run Tasks current')
      expect(text.split(/\s+/).length).toBeLessThanOrEqual(80)
    }
  })
  it('retains a reminder on ordinary reads without creating artificial work', () => {
    expect(trackingReminders('projects_list', false)).toHaveLength(1)
    expect(trackingReminders('projects_list', false)[0]).toContain(
      'If this tool is part of assigned work'
    )
  })
})
