import { DOCS_SET_KEYS } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import {
  DOCS_LAYERS,
  DOCS_LAYER_DEFINITIONS,
  docsLayerMeta,
  groupSetsByLayer,
  isSetVisibleInLayerMode,
  layerForDocSet,
  layerForUnitKind,
  parseDocsLayerModeParam,
  withLayerModeHref,
} from './docs-layers.js'

describe('docs-layers (D04 four layers)', () => {
  it('defines the four canonical layers in order: Guides, Reference, Internals, Operations', () => {
    expect(DOCS_LAYERS).toEqual([
      'guides',
      'reference',
      'internals',
      'operations',
    ])
    expect(DOCS_LAYER_DEFINITIONS.map((d) => d.label)).toEqual([
      'Guides',
      'Reference',
      'Internals',
      'Operations',
    ])
  })

  it('maps every SDK doc set key plus operations to the spec §1 layer', () => {
    const expected: Record<string, string> = {
      overview: 'guides',
      'get-started': 'guides',
      guides: 'guides',
      'knowledge-base': 'guides',
      'api-reference': 'reference',
      'sdk-reference': 'reference',
      'error-reference': 'reference',
      'cli-reference': 'reference',
      'mcp-tools': 'reference',
      internals: 'internals',
      operations: 'operations',
      configuration: 'operations',
      metrics: 'operations',
      changelog: 'operations',
    }
    for (const setKey of DOCS_SET_KEYS) {
      expect(layerForDocSet(setKey), setKey).toBe(expected[setKey])
    }
    expect(layerForDocSet('operations')).toBe('operations')
    expect(docsLayerMeta('internals').visibleInUsingMode).toBe(false)
  })

  it('maps unit kinds to their D04 layer', () => {
    expect(layerForUnitKind('how-to')).toBe('guides')
    expect(layerForUnitKind('endpoint')).toBe('reference')
    expect(layerForUnitKind('module')).toBe('internals')
    expect(layerForUnitKind('business-rule')).toBe('internals')
    expect(layerForUnitKind('runbook')).toBe('operations')
    expect(layerForUnitKind('config')).toBe('operations')
  })

  it('hides Internals in Using it mode unless active, and reveals Internals in How it is built mode', () => {
    expect(isSetVisibleInLayerMode('internals', 'using')).toBe(false)
    expect(isSetVisibleInLayerMode('internals', 'using', 'internals')).toBe(
      true
    )
    expect(isSetVisibleInLayerMode('internals', 'built')).toBe(true)
    expect(isSetVisibleInLayerMode('guides', 'using')).toBe(true)
    expect(isSetVisibleInLayerMode('api-reference', 'using')).toBe(true)
    expect(isSetVisibleInLayerMode('configuration', 'using')).toBe(true)
  })

  it('groups sets into the four layers in canonical order and filters Internals by mode', () => {
    const sets = [
      { key: 'configuration', label: 'Configuration' },
      { key: 'internals', label: 'Internals' },
      { key: 'api-reference', label: 'API reference' },
      { key: 'guides', label: 'Guides' },
      { key: 'overview', label: 'Overview' },
      { key: 'operations', label: 'Operations' },
    ]

    const usingGroups = groupSetsByLayer(sets, { mode: 'using' })
    expect(usingGroups.map((g) => g.label)).toEqual([
      'Guides',
      'Reference',
      'Operations',
    ])
    expect(usingGroups[0]!.items.map((s) => s.key)).toEqual([
      'guides',
      'overview',
    ])
    expect(usingGroups[2]!.items.map((s) => s.key)).toEqual([
      'configuration',
      'operations',
    ])

    const builtGroups = groupSetsByLayer(sets, { mode: 'built' })
    expect(builtGroups.map((g) => g.label)).toEqual([
      'Guides',
      'Reference',
      'Internals',
      'Operations',
    ])
    expect(builtGroups[2]!.items.map((s) => s.key)).toEqual(['internals'])
  })

  it('parses ?view= query parameter values', () => {
    expect(parseDocsLayerModeParam('built')).toBe('built')
    expect(parseDocsLayerModeParam('using')).toBe('using')
    expect(parseDocsLayerModeParam(['built', 'using'])).toBe('built')
    expect(parseDocsLayerModeParam('other')).toBeNull()
    expect(parseDocsLayerModeParam(null)).toBeNull()
  })

  it('adds ?view=built in built mode and removes it in using mode while keeping other params and hash', () => {
    expect(withLayerModeHref('/projects/p1/docs/api/customers', 'built')).toBe(
      '/projects/p1/docs/api/customers?view=built'
    )
    expect(
      withLayerModeHref('/projects/p1/docs/api/customers?lang=ts#create', 'built')
    ).toBe('/projects/p1/docs/api/customers?lang=ts&view=built#create')
    expect(
      withLayerModeHref(
        '/projects/p1/docs/api/customers?lang=ts&view=built#create',
        'using'
      )
    ).toBe('/projects/p1/docs/api/customers?lang=ts#create')
    expect(withLayerModeHref('#section-1', 'built')).toBe('#section-1')
    expect(withLayerModeHref('https://example.com/docs', 'built')).toBe(
      'https://example.com/docs'
    )
    expect(withLayerModeHref('//evil.example/docs', 'built')).toBe(
      '//evil.example/docs'
    )
  })

  it('keeps relative links and query-only hrefs relative when rewriting ?view= (F01)', () => {
    expect(withLayerModeHref('../a?lang=ts#h', 'built')).toBe(
      '../a?lang=ts&view=built#h'
    )
    expect(withLayerModeHref('../a?lang=ts&view=built#h', 'using')).toBe(
      '../a?lang=ts#h'
    )
    expect(withLayerModeHref('../guides/x', 'built')).toBe(
      '../guides/x?view=built'
    )
    expect(withLayerModeHref('sibling', 'built')).toBe('sibling?view=built')
    expect(withLayerModeHref('sibling?view=built', 'using')).toBe('sibling')
    expect(withLayerModeHref('./create#top', 'built')).toBe(
      './create?view=built#top'
    )
    expect(withLayerModeHref('?x=1', 'built')).toBe('?x=1&view=built')
    expect(withLayerModeHref('?x=1&view=built#h', 'using')).toBe('?x=1#h')
  })
})
