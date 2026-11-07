import { describe, expect, it } from 'vitest'
import { guidanceGlobToRegExp, matchesGuidancePath } from './paths.js'

const matches = (glob: string, path: string) =>
  guidanceGlobToRegExp(glob).test(path)

describe('guidance path globs', () => {
  it('matches a trailing globstar at any depth, including none', () => {
    expect(matches('apps/billing-api/**', 'apps/billing-api/src/a.ts')).toBe(
      true
    )
    expect(matches('apps/billing-api/**', 'apps/billing-api')).toBe(true)
    expect(matches('apps/billing-api/**', 'apps/billing-api-2/a.ts')).toBe(
      false
    )
  })
  it('matches a leading globstar', () => {
    expect(matches('**/*.sql', 'a.sql')).toBe(true)
    expect(matches('**/*.sql', 'x/y/a.sql')).toBe(true)
    expect(matches('**/*.sql', 'x/y/a.ts')).toBe(false)
  })
  it('matches a middle globstar', () => {
    expect(matches('a/**/z.ts', 'a/z.ts')).toBe(true)
    expect(matches('a/**/z.ts', 'a/b/c/z.ts')).toBe(true)
    expect(matches('a/**/z.ts', 'b/z.ts')).toBe(false)
  })
  it('keeps a single star and question mark within one segment', () => {
    expect(matches('src/*.ts', 'src/a.ts')).toBe(true)
    expect(matches('src/*.ts', 'src/x/a.ts')).toBe(false)
    expect(matches('src/?.ts', 'src/a.ts')).toBe(true)
    expect(matches('src/?.ts', 'src/ab.ts')).toBe(false)
  })
  it('treats regex metacharacters as literals', () => {
    expect(matches('a.(b)+.ts', 'a.(b)+.ts')).toBe(true)
    expect(matches('a.ts', 'axts')).toBe(false)
  })
  it('normalizes patterns and paths', () => {
    expect(matchesGuidancePath(['./src/**'], ['src\\a.ts'])).toBe(true)
    expect(matchesGuidancePath(['src/**'], ['/src/a.ts'])).toBe(true)
    expect(matchesGuidancePath(['src/**'], ['./lib/a.ts'])).toBe(false)
  })
})
