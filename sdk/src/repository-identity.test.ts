import { describe, expect, it } from 'vitest'
import { normalizeRepository } from './repository-identity.js'

describe('normalizeRepository', () => {
  it.each([
    ['git@github.com:owner/repo.git', 'github.com/owner/repo'],
    ['https://github.com/owner/repo', 'github.com/owner/repo'],
    ['https://github.com/owner/repo.git', 'github.com/owner/repo'],
    ['https://github.com/owner/repo/', 'github.com/owner/repo'],
    ['ssh://git@github.com/owner/repo.git', 'github.com/owner/repo'],
    ['ssh://git@github.com:22/owner/repo.git', 'github.com/owner/repo'],
    ['https://user:token@GitHub.com/Owner/Repo.git', 'github.com/owner/repo'],
    ['github.com/owner/repo', 'github.com/owner/repo'],
    ['  git@github.com:Owner/Repo  ', 'github.com/owner/repo'],
    ['', ''],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeRepository(input)).toBe(expected)
  })
})
