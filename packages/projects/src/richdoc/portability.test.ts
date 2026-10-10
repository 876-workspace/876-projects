import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const HERE = dirname(fileURLToPath(import.meta.url))

function moduleSources(): [string, string][] {
  return readdirSync(HERE)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .filter((name) => name !== 'test-helpers.ts')
    .map((name) => [name, readFileSync(join(HERE, name), 'utf8')])
}

describe('richdoc portability', () => {
  it('imports zod and relative modules only', () => {
    for (const [name, source] of moduleSources()) {
      const specifiers = [
        ...source.matchAll(/from\s+['"]([^'"]+)['"]/g),
        ...source.matchAll(/import\s+['"]([^'"]+)['"]/g),
      ].map((match) => match[1] as string)
      // Import-free modules (pure algorithms like textdiff) are trivially
      // portable; the contract below is that every present import is safe.
      for (const specifier of specifiers) {
        expect(
          specifier === 'zod' || specifier.startsWith('.'),
          `${name} imports ${specifier}`
        ).toBe(true)
      }
      expect(source.includes('require('), `${name} uses require`).toBe(false)
      for (const marker of [
        '@editorjs',
        '@tiptap',
        'react-dom',
        '@876/core',
        '@876/editor',
        '@876/ui',
        'server-only',
      ]) {
        expect(source.includes(marker), `${name} mentions ${marker}`).toBe(
          false
        )
      }
    }
  })

  it('touches no browser globals', () => {
    const memberAccess = /\b(window|document|navigator)\.[A-Za-z_$]/
    const storageAccess = /\b(localStorage|sessionStorage)\b/
    for (const [name, source] of moduleSources()) {
      expect(memberAccess.test(source), `${name} uses a DOM global`).toBe(false)
      expect(storageAccess.test(source), `${name} uses web storage`).toBe(false)
    }
  })

  it('is published as a package subpath', () => {
    const packageJson = JSON.parse(
      readFileSync(join(HERE, '..', '..', 'package.json'), 'utf8')
    ) as { exports?: Record<string, unknown> }
    expect(packageJson.exports?.['./richdoc']).toEqual({
      types: './src/richdoc/index.ts',
      default: './src/richdoc/index.ts',
    })
  })
})
