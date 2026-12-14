import { describe, expect, it } from 'vitest'
import { resolveModuleSetupStatus } from './module-setup-status'

describe('Workspace module review status', () => {
  it('reports unavailable for disabled, unentitled or unreadable settings independent of prior review', () => {
    expect(resolveModuleSetupStatus('not-in-plan', true)).toBe('Setup unavailable')
    expect(resolveModuleSetupStatus('disabled', true)).toBe('Setup unavailable')
    expect(resolveModuleSetupStatus('enabled', undefined)).toBe('Setup unavailable')
    expect(resolveModuleSetupStatus('enabled', 'true')).toBe('Setup unavailable')
  })

  it('shows a valid organization-wide review explicitly rather than treating enablement as review', () => {
    expect(resolveModuleSetupStatus('enabled', false)).toBe('Review needed')
    expect(resolveModuleSetupStatus('enabled', true)).toBe('Reviewed')
  })
})
