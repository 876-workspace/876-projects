import { describe, expect, it } from 'vitest'
import {
  CLOSING_WORDS,
  NON_CLOSING_WORDS,
  RELATION_WORDS,
  SKIP_WORDS,
  combineReferences,
  parseMagicWords,
  referencesFromBody,
  referencesFromBranch,
  referencesFromCommit,
  referencesFromTitle,
  referencesSchema,
  stripNonLinkingText,
} from '../magic-words.js'

const body = (text: string) => parseMagicWords(text, 'body-keyword')

describe('magic word grammar', () => {
  it.each(CLOSING_WORDS)('%s is closing', (word) => {
    expect(body(`${word} PROJ-1`)).toEqual([
      { identifier: 'PROJ-1', tier: 'closing', source: 'body-keyword' },
    ])
    expect(body(`${word.toUpperCase()}: proj-1`)[0]?.tier).toBe('closing')
  })
  it.each(NON_CLOSING_WORDS)('%s is non-closing', (word) => {
    expect(body(`${word} PROJ-1`)[0]?.tier).toBe('non-closing')
  })
  it.each(RELATION_WORDS)('%s is a relation', (word) => {
    expect(body(`${word} PROJ-1`)[0]?.tier).toBe('relation')
  })
  it.each(SKIP_WORDS)('%s skips', (word) => {
    expect(body(`${word} PROJ-1`)[0]?.tier).toBe('skip')
  })

  it('takes several identifiers after one word', () => {
    expect(
      body('Fixes PROJ-1, PROJ-2 and OPS-30 & WEB-4').map((r) => r.identifier)
    ).toEqual(['PROJ-1', 'PROJ-2', 'OPS-30', 'WEB-4'])
    expect(body('Closes PROJ-1 PROJ-2')).toHaveLength(2)
  })

  it('keeps tiers separate across words on one line', () => {
    expect(
      body('Fixes PROJ-1, relates to PROJ-2, skip PROJ-3').map((r) => [
        r.identifier,
        r.tier,
      ])
    ).toEqual([
      ['PROJ-1', 'closing'],
      ['PROJ-2', 'relation'],
      ['PROJ-3', 'skip'],
    ])
  })

  it('does not match words inside other words or malformed identifiers', () => {
    expect(body('prefix PROJ-1')).toEqual([])
    expect(body('Fixes PROJ-0')).toEqual([])
    expect(body('Fixes PROJ-2x')).toEqual([])
    expect(body('Reference PROJ-1')).toEqual([])
  })

  it('ignores fenced code, inline code, quotes and hidden comments', () => {
    const text = [
      'Real: fixes PROJ-1',
      '```',
      'fixes PROJ-2',
      '```',
      '~~~sh',
      'closes PROJ-3',
      '~~~',
      'inline `closes PROJ-4` code',
      '> closes PROJ-5',
      '<!-- closes PROJ-6 -->',
      '<!-- 876-linkback:iss_1 -->',
    ].join('\n')
    expect(body(text).map((r) => r.identifier)).toEqual(['PROJ-1'])
    expect(new Set(referencesFromBody(text).map((r) => r.identifier))).toEqual(
      new Set(['PROJ-1'])
    )
  })

  it('treats an unclosed fence as code to the end of the text', () => {
    expect(stripNonLinkingText('ok\n```\ncloses PROJ-9')).not.toContain(
      'PROJ-9'
    )
  })
})

describe('reference sources', () => {
  it('branch and title bare ids are closing, body bare ids are relation', () => {
    expect(referencesFromBranch('feature/proj-12-thing')).toEqual([
      { identifier: 'PROJ-12', tier: 'closing', source: 'branch' },
    ])
    expect(referencesFromTitle('PROJ-3 add thing')[0]).toMatchObject({
      tier: 'closing',
      source: 'title',
    })
    expect(referencesFromBody('see PROJ-4 for context')).toEqual([
      { identifier: 'PROJ-4', tier: 'relation', source: 'body' },
    ])
  })

  it('links commits only through a magic word', () => {
    expect(referencesFromCommit('PROJ-5 tweak')).toEqual([])
    expect(referencesFromCommit('tweak\n\nFixes PROJ-5')).toEqual([
      { identifier: 'PROJ-5', tier: 'closing', source: 'commit-keyword' },
    ])
  })
})

describe('combineReferences', () => {
  it('lets a skip win over every other tier', () => {
    const [result] = combineReferences([
      ...referencesFromBranch('proj-1-x'),
      ...parseMagicWords('closes PROJ-1', 'title-keyword'),
      ...parseMagicWords('ignore PROJ-1', 'body-keyword'),
    ])
    expect(result).toMatchObject({ identifier: 'PROJ-1', tier: 'skip' })
  })

  it('lets an explicit non-closing word keep a branch from closing', () => {
    const [result] = combineReferences([
      ...referencesFromBranch('proj-1-x'),
      ...parseMagicWords('Part of PROJ-1', 'body-keyword'),
    ])
    expect(result).toMatchObject({
      tier: 'non-closing',
      source: 'body-keyword',
    })
  })

  it('takes the strongest explicit tier and caps the result', () => {
    const [result] = combineReferences([
      ...parseMagicWords('refs PROJ-1', 'body-keyword'),
      ...parseMagicWords('fixes PROJ-1', 'title-keyword'),
    ])
    expect(result).toMatchObject({ tier: 'closing', source: 'title-keyword' })
    const many = Array.from({ length: 40 }, (_, i) => `PROJ-${i + 1}`).join(' ')
    expect(combineReferences(referencesFromBranch(many))).toHaveLength(20)
  })

  it('reports non-identifiers verbatim so the resolver can drop them', () => {
    expect(
      referencesFromTitle('UTF-8 and SHA-256 support').map((r) => r.identifier)
    ).toEqual(['UTF-8', 'SHA-256'])
  })
})

describe('stored reference bounds', () => {
  it('keeps body references within referencesSchema for over-limit input', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `PROJ-${i + 1}`)
    const text = `Fixes ${ids.join(', ')}\n${ids.join(' ')} PROJ-${'9'.repeat(45)}`
    const refs = referencesFromBody(text)
    expect(refs.length).toBe(40)
    expect(referencesSchema.safeParse(refs).success).toBe(true)
  })
  it('drops over-long identifiers and caps commit references', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `PROJ-${i + 1}`)
    const refs = referencesFromCommit(
      `Fixes PROJ-${'9'.repeat(45)} ${ids.join(' ')}`
    )
    expect(refs.length).toBeLessThanOrEqual(40)
    expect(refs.some((r) => r.identifier.length > 40)).toBe(false)
    expect(refs[0]?.identifier).toBe('PROJ-1')
    expect(referencesSchema.safeParse(refs).success).toBe(true)
  })
})
