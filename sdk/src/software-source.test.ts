import { describe, expect, it } from 'vitest'
import { resolveSourceTarget } from './software-source.js'

const base = {
  defaultBranch: 'main',
  path: 'src/a b/ü.ts',
  observedRevision: 'a'.repeat(40),
  startLine: 2,
  endLine: 4,
}

describe('resolveSourceTarget', () => {
  it.each([
    [
      'github',
      'https://github.com/acme/repo',
      `/blob/${'a'.repeat(40)}/src/a%20b/%C3%BC.ts#L2-L4`,
    ],
    [
      'gitlab',
      'https://gitlab.com/acme/repo',
      `/-/blob/${'a'.repeat(40)}/src/a%20b/%C3%BC.ts#L2-4`,
    ],
    [
      'bitbucket',
      'https://bitbucket.org/acme/repo',
      `/src/${'a'.repeat(40)}/src/a%20b/%C3%BC.ts#lines-2:4`,
    ],
  ])('encodes a %s permalink', (providerKey, repositoryUrl, expected) => {
    const target = resolveSourceTarget({ ...base, providerKey, repositoryUrl })
    expect(target.permalink).toBe(`${repositoryUrl}${expected}`)
    expect(target.branchUrl).toContain('/main/')
  })

  it('offers copy path only for unsupported or unsafe repositories', () => {
    expect(
      resolveSourceTarget({
        ...base,
        providerKey: 'github',
        repositoryUrl: 'https://evil.test/acme/repo',
      })
    ).toEqual({
      provider: 'generic-git',
      permalink: null,
      branchUrl: null,
      copyPath: base.path,
    })
    expect(
      resolveSourceTarget({ ...base, providerKey: null, repositoryUrl: null })
        .permalink
    ).toBeNull()
  })

  it('does not call a branch name a permanent revision', () => {
    const target = resolveSourceTarget({
      ...base,
      observedRevision: null,
      providerKey: 'github',
      repositoryUrl: 'https://github.com/acme/repo',
    })
    expect(target.permalink).toBeNull()
    expect(target.branchUrl).toContain('/main/')
  })
})
