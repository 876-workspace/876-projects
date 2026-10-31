import { describe, expect, it } from 'vitest'
import { resolveBrandAccent } from './accent'

describe('resolveBrandAccent', () => {
  it('gives Codex blue and Claude its orange', () => {
    expect(resolveBrandAccent('harnesses/codex-cli')).toBe('#3b6cff')
    expect(resolveBrandAccent('harnesses/claude-code')).toBe('#d97757')
  })

  it('returns null for unknown or missing keys', () => {
    expect(resolveBrandAccent('harnesses/unknown')).toBeNull()
    expect(resolveBrandAccent(null)).toBeNull()
  })
})
