import { describe, expect, it } from 'vitest'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import { harnessNameClaims, launchHarnessId } from '@876/projects/ai-catalog/seed'

describe('launchHarnessId', () => {
  it('accepts a launch id, catalog name, catalog key or binary in any case', () => {
    expect(launchHarnessId('Grok')).toBe('grok')
    expect(launchHarnessId('grok build')).toBe('grok')
    expect(launchHarnessId('Claude Code')).toBe('claude')
    expect(launchHarnessId('cursor-agent')).toBe('cursor')
    expect(launchHarnessId('Copilot')).toBe('copilot')
    expect(launchHarnessId('unknown-tool')).toBeUndefined()
  })

  it('gives each name to one harness', () => {
    const claims = harnessNameClaims()
    for (const [name, id] of claims) {
      expect(id, name).not.toBe('ambiguous')
    }
    for (const id of Object.keys(HARNESS_LAUNCH_PROFILES)) {
      expect(launchHarnessId(id)).toBe(id)
    }
  })
})
