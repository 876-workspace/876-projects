import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('17i: Correction handoff uses only local, non-delegating code', () => {
  const dir = new URL('./', import.meta.url)
  const sources = readdirSync(dir)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => ({ name, text: readFileSync(new URL(name, dir), 'utf-8') }))

  it('no reviews module file imports a delegation module', () => {
    expect(sources.length).toBeGreaterThan(0)
    for (const { text } of sources) {
      expect(text).not.toMatch(/from\s+['"][^'"]*delegation[^'"]*['"]/)
      expect(text).not.toMatch(/from\s+['"][^'"]*managed-delegation[^'"]*['"]/)
    }
  })

  it('no reviews module file imports a hosted extension or private package', () => {
    for (const { text } of sources) {
      expect(text).not.toMatch(/from\s+['"]@876\/(cloud|hosted|private)/)
    }
  })
})
