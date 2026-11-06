import { describe, expect, it } from 'vitest'
import {
  buildScopeOverlapWarnings,
  findScopeOverlaps,
  isActiveBrief,
  normalizeScopePath,
  scopePathsOverlap,
} from '../delivery.scope-overlap.js'

describe('normalizeScopePath', () => {
  it.each([
    ['./src/a/', 'src/a'],
    ['src//a///b', 'src/a/b'],
    ['src/a/**', 'src/a'],
    ['src/a/**/', 'src/a'],
    ['**', ''],
    ['.', ''],
    ['src\\a', 'src/a'],
    ['src/*.ts', 'src/*.ts'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeScopePath(input)).toBe(expected)
  })
})

describe('scopePathsOverlap', () => {
  it.each([
    ['src/a.ts', 'src/a.ts', true],
    ['src/a', './src/a/', true],
    ['src/a', 'src/a/**', true],
    ['src/a', 'src/ab', false],
    ['src/a/**', 'src/ab/**', false],
    ['src/a', 'src/a/b/c.ts', true],
    ['src/a/b.ts', 'src/a/c.ts', false],
    [
      'apps/api/src/modules/delivery/**',
      'apps/api/src/modules/delivery/x.ts',
      true,
    ],
    ['apps/api/src/modules/delivery/**', 'apps/api/src/modules/docs/**', false],
    ['src/features/*/presence/*.tsx', 'src/features/chat/presence/a.tsx', true],
    ['src/features/*/presence/*.tsx', 'src/features/chat/other/a.tsx', true],
    ['src/features/*/presence/*.tsx', 'src/other/**', false],
    ['src/a*', 'src/ab/c.ts', true],
    ['src/*.ts', 'lib/x.ts', false],
    ['**', 'anything/here.ts', true],
    ['.', 'x', true],
  ])('%s vs %s -> %s', (a, b, expected) => {
    expect(scopePathsOverlap(a, b)).toBe(expected)
    expect(scopePathsOverlap(b, a)).toBe(expected)
  })
})

describe('findScopeOverlaps', () => {
  const none: string[] = []
  it('reports the narrower path', () => {
    expect(
      findScopeOverlaps(
        { scopePaths: ['apps/api/**'], forbiddenPaths: none },
        { scopePaths: ['apps/api/src/labels/**'], forbiddenPaths: none }
      )
    ).toEqual(['apps/api/src/labels'])
  })
  it('returns nothing for disjoint scopes and de-duplicates', () => {
    expect(
      findScopeOverlaps(
        { scopePaths: ['a'], forbiddenPaths: none },
        { scopePaths: ['b'], forbiddenPaths: none }
      )
    ).toEqual([])
    expect(
      findScopeOverlaps(
        { scopePaths: ['a/x', 'a/x/'], forbiddenPaths: none },
        { scopePaths: ['a'], forbiddenPaths: none }
      )
    ).toEqual(['a/x'])
  })
  it('ignores paths forbidden by either brief', () => {
    const a = { scopePaths: ['src/a/**'], forbiddenPaths: none }
    const b = { scopePaths: ['src/a/x/**', 'src/a/y.ts'], forbiddenPaths: none }
    expect(findScopeOverlaps(a, b)).toEqual(['src/a/x', 'src/a/y.ts'])
    expect(findScopeOverlaps(a, { ...b, forbiddenPaths: ['src/a/x'] })).toEqual(
      ['src/a/y.ts']
    )
    expect(
      findScopeOverlaps({ ...a, forbiddenPaths: ['./src/a/y.ts'] }, b)
    ).toEqual(['src/a/x'])
  })
  it('does not let a forbidden glob excuse a broader path', () => {
    expect(
      findScopeOverlaps(
        { scopePaths: ['src/a'], forbiddenPaths: ['src/**/*.test.ts'] },
        { scopePaths: ['src/a'], forbiddenPaths: none }
      )
    ).toEqual(['src/a'])
  })
  it('treats exact matches as overlaps', () => {
    expect(
      findScopeOverlaps(
        { scopePaths: ['src/f.ts'], forbiddenPaths: none },
        { scopePaths: ['./src/f.ts'], forbiddenPaths: none }
      )
    ).toEqual(['src/f.ts'])
  })
})

describe('buildScopeOverlapWarnings', () => {
  const subject = { scopePaths: ['src/**'], forbiddenPaths: [] }
  it('caps warnings at 10 and paths at 5', () => {
    const others = Array.from({ length: 15 }, (_, i) => ({
      id: `b${i}`,
      key: `k${i}`,
      title: `T${i}`,
      phaseNumber: i === 0 ? 2 : null,
      scopePaths: Array.from({ length: 8 }, (_, j) => `src/d${j}/**`),
      forbiddenPaths: [],
    }))
    const warnings = buildScopeOverlapWarnings(subject, others)
    expect(warnings).toHaveLength(10)
    expect(warnings[0]).toMatchObject({ briefId: 'b0', phaseNumber: 2 })
    expect(warnings[0]?.paths).toHaveLength(5)
    expect(warnings[1]).not.toHaveProperty('phaseNumber')
  })
  it('truncates long paths', () => {
    const [warning] = buildScopeOverlapWarnings(subject, [
      {
        id: 'b',
        key: 'k',
        title: 't',
        scopePaths: [`src/${'x'.repeat(400)}`],
        forbiddenPaths: [],
      },
    ])
    expect(warning?.paths[0]?.length).toBeLessThanOrEqual(201)
  })
})

describe('isActiveBrief', () => {
  it.each([
    ['ready', null, true],
    ['dispatched', null, true],
    ['running', null, true],
    ['draft', null, false],
    ['superseded', null, false],
    ['completed', null, false],
    ['failed', null, false],
    ['running', 5n, false],
  ])('%s closedAt=%s -> %s', (status, closedAt, expected) => {
    expect(isActiveBrief({ status, closedAt })).toBe(expected)
  })
})
