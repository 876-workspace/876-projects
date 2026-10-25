import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bindingIdentityKey } from './software.binding-identity.js'

describe('source binding identity', () => {
  it('preserves existing repository hashes exactly', () => {
    const old = createHash('sha256')
      .update(JSON.stringify(['repo', 'path', 'src/a.ts', null]))
      .digest('hex')
    expect(bindingIdentityKey('project', 'repo', 'path', 'src/a.ts')).toBe(old)
  })
  it('isolates repository-less paths and symbols by Project', () => {
    for (const kind of ['path', 'symbol']) {
      expect(bindingIdentityKey('a', null, kind, 'src/a.ts')).not.toBe(
        bindingIdentityKey('b', null, kind, 'src/a.ts')
      )
    }
  })
})
