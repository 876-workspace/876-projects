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

describe('agent result hints', () => {
  it('adds one line for untracked writes and keeps at most one next hint', async () => {
    const { agentTrackingResult } = await import('./tracking-reminders')
    const result = agentTrackingResult(
      {
        content: [
          { type: 'text', text: 'Saved.\nnext: first\nnext: second' },
          { type: 'text', text: 'next: third' },
        ],
      },
      true
    )
    const text = result.content
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('\n')
    expect(text.match(/next:/g)).toHaveLength(1)
    expect(text.split('\n').at(-1)).toBe(
      'No 876 session yet — call session_start when you begin implementation.'
    )
    expect(
      JSON.stringify(
        agentTrackingResult(
          { content: [{ type: 'text', text: 'Read.' }] },
          false
        )
      )
    ).not.toContain('No 876 session')
  })
})
