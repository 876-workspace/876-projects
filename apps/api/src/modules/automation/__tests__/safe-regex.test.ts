import { describe, expect, it } from 'vitest'
import { branchRegexMatches, validateBranchRegex } from '../safe-regex.js'

describe('validateBranchRegex', () => {
  it('accepts ordinary branch patterns', () => {
    for (const pattern of [
      'release/.*',
      'release/[0-9]+\\.[0-9]+',
      '(main|master)',
      'feature/(a|b)-.+',
      'v[0-9]{1,3}',
    ])
      expect(validateBranchRegex(pattern), pattern).toEqual({ ok: true })
  })

  it('rejects catastrophic and unsupported shapes', () => {
    for (const pattern of [
      '(a+)+',
      '(a*)*',
      '(a|aa)+',
      '((a+)b)+',
      '(a+){2,}',
      '(.*)\\1',
      '(?=a)a',
      '.*.*.*.*',
      'a{1,1000}',
      '(',
      '[a',
      '',
    ])
      expect(validateBranchRegex(pattern).ok, pattern).toBe(false)
  })

  it('rejects wrapped alternation and large bounded repeats of an alternation', () => {
    for (const pattern of [
      '((a|aa))+',
      '(((a|aa)))*',
      '(a|aa){1,100}',
      '(a|aa){4,5}',
      '((a|aa)){1,50}',
    ])
      expect(validateBranchRegex(pattern).ok, pattern).toBe(false)
  })

  it('still accepts ordinary alternation and small bounded repeats', () => {
    for (const pattern of [
      '(feat|fix)/.+',
      '(a|b)?',
      '(a|b){1,3}',
      '((feat|fix))/[a-z-]+',
      'release/(v1|v2)\\.[0-9]+',
      '(?:main|dev)',
    ])
      expect(validateBranchRegex(pattern), pattern).toEqual({ ok: true })
  })

  it('does not let catastrophic alternation patterns run', () => {
    const started = Date.now()
    for (const pattern of ['((a|aa))+', '(a|aa){1,100}'])
      expect(branchRegexMatches(pattern, `${'a'.repeat(41)}!`)).toBe(false)
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('rejects patterns over the length cap', () => {
    expect(validateBranchRegex('a'.repeat(201))).toEqual({
      ok: false,
      reason: 'too-long',
    })
  })
})

describe('branchRegexMatches', () => {
  it('matches the whole branch name only', () => {
    expect(branchRegexMatches('release/.*', 'release/1.2')).toBe(true)
    expect(branchRegexMatches('release', 'release/1.2')).toBe(false)
  })
  it('never matches with an unsafe stored pattern or an oversized input', () => {
    expect(branchRegexMatches('(a+)+', 'aaaa')).toBe(false)
    expect(branchRegexMatches('.*', 'a'.repeat(300))).toBe(false)
  })
  it('stays fast on an adversarial input', () => {
    const started = Date.now()
    branchRegexMatches('(a+)+b', 'a'.repeat(250))
    expect(Date.now() - started).toBeLessThan(100)
  })
})
