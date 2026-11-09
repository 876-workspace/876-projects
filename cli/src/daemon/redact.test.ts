import { describe, expect, it } from 'vitest'

import { redactSecrets } from './redact.js'

describe('redactSecrets', () => {
  it('redacts known secrets and token patterns', () => {
    const text = redactSecrets(
      'auth Bearer abcdefghijklmnop and PROJECTS_DELEGATION_TOKEN=s3cretvalue1 raw s3cretvalue1',
      ['s3cretvalue1']
    )
    expect(text).not.toContain('s3cretvalue1')
    expect(text).not.toContain('abcdefghijklmnop')
  })
})
