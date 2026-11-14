import { describe, expect, it } from 'vitest'
import type { DocsNavPage } from '@876/projects/contracts'

import {
  codeExamplesFromFields,
  groupUnitPagesForNav,
  parseFieldsMarkdown,
  splitExhibitFences,
  unitMetaFromPage,
  type DocsUnitNavPage,
} from './docs-units.js'

function page(
  id: string,
  kind: DocsUnitNavPage['unit']['kind'],
  over: Partial<DocsNavPage> & { unitKey?: string } = {}
): DocsUnitNavPage {
  const { unitKey, ...rest } = over
  return {
    id,
    key: `k-${id}`,
    title: `Title ${id}`,
    summary: null,
    mode: 'reference',
    lifecycle: 'active',
    entityId: null,
    parentPageId: null,
    navigationOrder: null,
    ...rest,
    unit: { kind, unitKey: unitKey ?? null, status: 'draft' },
  } as DocsUnitNavPage
}

describe('groupUnitPagesForNav', () => {
  it('retains metric and analytics-report pages in their owner navigation', () => {
    const groups = groupUnitPagesForNav(
      [
        page('metric', 'metric', { entityId: 'owner' }),
        page('report', 'analytics-report', { entityId: 'owner' }),
      ],
      [
        {
          id: 'owner',
          name: 'Billing',
          kind: 'subsystem',
          parentEntityId: null,
        },
      ]
    )
    expect(groups[0]!.sections[0]!.label).toBe('Metric or analytics report')
    expect(
      groups[0]!.sections
        .flatMap((section) => section.pages.map((entry) => entry.id))
        .sort()
    ).toEqual(['metric', 'report'])
  })
  const entities = [
    { id: 'app', name: 'Web app', kind: 'application', parentEntityId: null },
    { id: 'sub', name: 'Billing', kind: 'subsystem', parentEntityId: 'app' },
  ]
  it('nests entities and orders kind sections', () => {
    const groups = groupUnitPagesForNav(
      [
        page('1', 'business-rule', { entityId: 'sub' }),
        page('2', 'feature', { entityId: 'sub' }),
        page('3', 'overview', { entityId: 'app' }),
      ],
      entities
    )
    expect(groups).toHaveLength(1)
    expect(groups[0]!.name).toBe('Web app')
    expect(groups[0]!.sections.map((s) => s.label)).toEqual(['Overview'])
    const sub = groups[0]!.children[0]!
    expect(sub.name).toBe('Billing')
    expect(sub.sections.map((s) => s.label)).toEqual([
      'Features',
      'Business rules',
    ])
  })
  it('puts pages with an unknown entity under Other pages, never a path', () => {
    const groups = groupUnitPagesForNav(
      [
        page('1', 'module', { unitKey: 'module:apps/api/billing' }),
        page('2', 'module'),
      ],
      entities
    )
    expect(groups.map((g) => g.name)).toEqual(['Other pages'])
    expect(groups[0]!.sections[0]!.pages).toHaveLength(2)
  })
})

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
  })
  it('returns null for pages without unit fields and ignores bad values', () => {
    expect(unitMetaFromPage({ unitKind: null, unitKey: null })).toBeNull()
    expect(unitMetaFromPage({ unitKind: 'nope', unitStatus: 'x' })).toBeNull()
  })
})
