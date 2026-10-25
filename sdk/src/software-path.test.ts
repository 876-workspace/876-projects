import { describe, expect, it } from 'vitest'
import { normalizeRepositoryPath } from './software-path.js'

describe('normalizeRepositoryPath', () => {
  it('keeps safe repository-root paths and normalizes Unicode', () => {
    expect(normalizeRepositoryPath('src/a b/u\u0308.ts')).toBe('src/a b/ü.ts')
    expect(normalizeRepositoryPath('src/Case.ts')).toBe('src/Case.ts')
  })

  it.each([
    '../secrets',
    'src/../secrets',
    '/etc/passwd',
    'https://x',
    'C:/secrets',
    'src\\file.ts',
    'src/./file.ts',
    'src//file.ts',
    'src/\u0000file.ts',
    'a'.repeat(1025),
  ])('rejects unsafe path %s', (path) => {
    expect(() => normalizeRepositoryPath(path)).toThrow()
  })
})
