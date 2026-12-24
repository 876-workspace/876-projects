import { describe, expect, it } from 'vitest'

import { parseCatalogQuery } from './search-query.js'

describe('parseCatalogQuery', () => {

  it('parses a standalone canonical effort with no remaining terms', () => {
    expect(parseCatalogQuery('max')).toEqual({
      terms: [],
      effort: 'max',
      normalized: '',
    })
  })

  it('joins multi-token queries with hyphens and converts separators', () => {
    expect(parseCatalogQuery('  Opus   5.5 ')).toEqual({
      terms: ['opus', '5-5'],
      effort: null,
      normalized: 'opus-5-5',
    })
    expect(parseCatalogQuery('claude_sonnet_5.5 medium')).toEqual({
      terms: ['claude-sonnet-5-5'],
      effort: 'medium',
      normalized: 'claude-sonnet-5-5',
    })
  })

  it('only strips effort when it is the last token', () => {
    expect(parseCatalogQuery('high sonnet')).toEqual({
      terms: ['high', 'sonnet'],
      effort: null,
      normalized: 'high-sonnet',
    })
  })
})
