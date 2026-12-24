import { describe, expect, it } from 'vitest'

import { resolveUserStatus } from './user-status.js'

describe('resolveUserStatus', () => {

  it('treats all as the explicit no-filter opt-out', () => {
    expect(resolveUserStatus('all')).toBe('all')
  })

  it.each(['active', 'suspended'])('keeps the known status %s', (status) => {
    expect(resolveUserStatus(status)).toBe(status)
  })

  it('falls back to Active for an unknown status', () => {
    expect(resolveUserStatus('bogus')).toBe('active')
  })
})
