import { describe, expect, it } from 'vitest'

import {
  codeExamplesFromFields,
  parseFieldsMarkdown,
  splitExhibitFences,
  unitMetaFromPage,
} from './docs-units.js'

describe('parseFieldsMarkdown', () => {
  it('parses fenced JSON and rejects invalid JSON', () => {
    expect(parseFieldsMarkdown('```json\n{"a":1}\n```')).toEqual({
      ok: true,
      fields: { a: 1 },
    })
    expect(parseFieldsMarkdown('```json\n{oops\n```').ok).toBe(false)
  })
})

describe('codeExamplesFromFields', () => {
  it('reads sdk-method examples and endpoint example', () => {
    expect(
      codeExamplesFromFields('sdk-method', {
        examples: [{ language: 'ts', title: 'A', code: 'x()' }],
      })
    ).toHaveLength(1)
    expect(
      codeExamplesFromFields('endpoint', { example: 'curl' })[0]!.code
    ).toBe('curl')
    expect(codeExamplesFromFields('module', { example: 'curl' })).toEqual([])
  })
})

describe('splitExhibitFences', () => {
  it('splits exhibit fences from markdown', () => {
    const parts = splitExhibitFences('a\n```exhibit diagram.flow\n{}\n```\nb')
    expect(parts.map((p) => p.type)).toEqual([
      'markdown',
      'exhibit',
      'markdown',
    ])
  })
})

describe('unitMetaFromPage', () => {
  it('reads unit fields straight off the page, including stubs', () => {
    expect(
      unitMetaFromPage({
        unitKind: 'module',
        unitKey: 'module:apps/api/index',
        unitStatus: 'stub',
      })
    ).toEqual({
      kind: 'module',
      unitKey: 'module:apps/api/index',
      status: 'stub',
    })
    for (const kind of [
      'ui-surface',
      'permissions',
      'runbook',
      'quickstart',
    ] as const) {
      expect(
        unitMetaFromPage({
          unitKind: kind,
          unitKey: `${kind}:./item`,
          unitStatus: 'verified',
        })
      ).toEqual({
        kind,
        unitKey: `${kind}:./item`,
        status: 'verified',
      })
    }
  })
  it('returns null for pages without unit fields and ignores bad values', () => {
    expect(unitMetaFromPage({ unitKind: null, unitKey: null })).toBeNull()
    expect(unitMetaFromPage({ unitKind: 'nope', unitStatus: 'x' })).toBeNull()
  })
})
