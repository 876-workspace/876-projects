import { describe, expect, it } from 'vitest'

import { parseCatalogQuery } from './search-query.js'

describe('parseCatalogQuery', () => {
  it('extracts a trailing canonical effort from a query', () => {
    expect(parseCatalogQuery('sonnet high')).toEqual({
      terms: ['sonnet'],
      effort: 'high',
      normalized: 'sonnet',
    })
  })

  it('normalizes dots and underscores to hyphens alongside a trailing effort', () => {
    expect(parseCatalogQuery('gpt-6.2-sol xhigh')).toEqual({
      terms: ['gpt-6-2-sol'],
      effort: 'xhigh',
      normalized: 'gpt-6-2-sol',
    })
  })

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

  it('handles blank queries', () => {
    expect(parseCatalogQuery('   ')).toEqual({
      terms: [],
      effort: null,
      normalized: '',
    })
  })
})
