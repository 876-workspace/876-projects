import { readdirSync, readFileSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const policy = JSON.parse(
  readFileSync(resolve(root, 'public-exports.json'), 'utf8')
) as {
  runtimeNeutral: string[]
  nodeUtilities: string[]
  transitionalHosted: { exports: string[]; phase: string; reason: string }
  wildcardSources: Record<string, string[]>
}
const excluded =
  /\.(?:test|spec)\.[^/]+$|\/(?:__tests__|__fixtures__|fixtures|test)\/|\/(?:test-credential|test-helpers|testing)\.[^/]+$/

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    return entry.isDirectory() ? sources(path) : [path]
  })
}

describe('SDK publication policy', () => {
  it('classifies every export exactly once without allowing new unreviewed subpaths', () => {
    const classified = [
      ...policy.runtimeNeutral,
      ...policy.nodeUtilities,
      ...policy.transitionalHosted.exports,
    ]
    expect(new Set(classified).size).toBe(classified.length)
    expect(classified.toSorted()).toEqual(
      Object.keys(manifest.exports).toSorted()
    )
    expect(policy.runtimeNeutral).toEqual(
      expect.arrayContaining([
        '.',
        './product',
        './providers',
        './session',
        './service',
        './operator',
        './integration',
      ])
    )
  })

  it('ratchets wildcard source exports instead of silently approving new folded files', () => {
    expect(Object.keys(policy.wildcardSources).toSorted()).toEqual(
      Object.keys(manifest.exports)
        .filter((key) => key.includes('*'))
        .toSorted()
    )
    for (const [key, approved] of Object.entries(policy.wildcardSources)) {
      const target = manifest.exports[key]['projects-source'] as string
      const directory = resolve(root, target.slice(0, target.indexOf('*')))
      const actual = sources(directory)
        .map((path) => relative(root, path).replaceAll('\\', '/'))
        .filter((path) => path.endsWith('.ts') && !excluded.test(path))
        .toSorted()
      expect(actual.length).toBeGreaterThan(0)
      expect(actual, key).toEqual(approved)
    }
  })

  it('rejects private runtime dependencies and broad publication directory selectors', () => {
    expect(
      ['dependencies', 'peerDependencies', 'optionalDependencies'].flatMap(
        (field) =>
          Object.keys(manifest[field] ?? {}).filter((name) =>
            name.startsWith('@876/')
          )
      )
    ).toEqual([])
    expect(manifest.files).not.toContain('src')
    expect(manifest.files).not.toContain('dist')
    expect(manifest.files).toEqual([
      'dist/**/*.js',
      'dist/**/*.d.ts',
      'dist/**/*.json',
      'src/**/*.ts',
      'src/**/*.json',
      '!**/*.test.*',
      '!**/*.spec.*',
      '!**/__tests__/**',
      '!**/__fixtures__/**',
      '!**/fixtures/**',
      '!**/test/**',
      '!**/test-credential.*',
      '!**/test-helpers.*',
      '!**/testing.*',
      'public-exports.json',
      'README.md',
      'LICENSE',
    ])
  })

  it('records remaining folded contracts as transitional hosted surface', () => {
    expect(policy.transitionalHosted.exports).toEqual([
      './shared/*',
      './shared/core/countries.json',
    ])
    expect(policy.transitionalHosted.phase).toBe('M6')
    expect(policy.transitionalHosted.reason).toMatch(
      /not a fully decoupled community surface/
    )
  })
})
