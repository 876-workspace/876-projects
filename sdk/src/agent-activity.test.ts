import { describe, expect, it } from 'vitest'
import { sanitizeActivityText } from './agent-activity.js'

describe('sanitizeActivityText', () => {
  it('collapses to one capped line', () => {
    expect(sanitizeActivityText('Editing\n  a.ts\tnow')).toBe(
      'Editing a.ts now'
    )
    const long = sanitizeActivityText('x '.repeat(200))!
    expect(long.length).toBeLessThanOrEqual(120)
    expect(long.endsWith('…')).toBe(true)
  })
  it('redacts secrets and credentialed URLs', () => {
    for (const input of [
      'curl https://user:pw@example.com/x',
      'open https://x.test/cb?token=abc123',
      'using ghp_abcdefghijklmnopqrstuvwxyz0123',
      'Bearer abcdefghijklmnop',
      'API_KEY=supersecretvalue',
      'password: hunter2hunter2',
      'key sk-ant-api03-abcdefghijklmnopqrstuv',
      'AKIAABCDEFGHIJKLMNOP in env',
      'eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.abcdefgh',
      'blob ' + 'a1b2c3d4'.repeat(8),
    ]) {
      const out = sanitizeActivityText(input)!
      expect(out).toContain('[redacted]')
      expect(out).not.toMatch(
        /hunter2|supersecret|pw@|abc123|abcdefghijklmnopqrstuvwxyz|AKIAABC/
      )
    }
  })
  it('keeps ordinary labels and rejects empty or non-string input', () => {
    expect(sanitizeActivityText('Editing project-progress.service.ts')).toBe(
      'Editing project-progress.service.ts'
    )
    expect(sanitizeActivityText('  \n ')).toBeNull()
    expect(sanitizeActivityText(42)).toBeNull()
  })
})
