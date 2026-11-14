import { describe, expect, it } from 'vitest'
import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  DOCS_UNIT_ENTITY_SHAPE,
  DOCS_PROJECT_TYPES,
  DOCS_INTERFACE_KINDS,
  SOFTWARE_CONTAINER_SHAPE,
  compactDocsTemplate,
  defineDocsTemplate,
  docsUnitKey,
  DOCS_SETS,
  DOCS_SET_KEYS,
  docsSetForPage,
  DOCS_DEPTHS,
  docsDepthRank,
  DOCS_CHANGE_NOTE_PHRASES,
  isDocsPlaceholder,
  missingDocsFields,
} from './docs-templates.js'
import { DOC_GENERATOR_NAMES } from './doc-generator-contracts.js'
import { DOCS_PAGE_MODES } from './types/docs.js'
import { docsWriteUnitsInputSchema } from './types/docs-units.js'

describe('documentation unit templates', () => {
  it('assigns explicit and default field depths', () => {
    const template = defineDocsTemplate(
      'concept',
      'example',
      'explanation',
      {
        basic: ['string', 'basic', 'A basic field'],
        ordinary: ['string', 'An ordinary field'],
        example: 'string',
      },
      ['basic', 'ordinary', 'example']
    )
    expect(
      template.fields.map(({ name, level, description }) => ({
        name,
        level,
        description,
      }))
    ).toEqual([
      { name: 'basic', level: 'basic', description: 'A basic field' },
      { name: 'ordinary', level: 'standard', description: 'An ordinary field' },
      {
        name: 'example',
        level: 'extensive',
        description:
          'example: observed concept contract; state unknowns explicitly.',
      },
    ])
    expect(DOCS_DEPTHS.map(docsDepthRank)).toEqual([0, 1, 2])
  })
  it.each(DOCS_UNIT_KINDS)(
    'gives every %s field a section the template names',
    (kind) => {
      const { fields, sections } = DOCS_TEMPLATES[kind]
      for (const field of fields) expect(sections).toContain(field.section)
    }
  )
  it('throws for a field with no section', () => {
    expect(() =>
      defineDocsTemplate('metric', 'x', 'reference', { unplaced: 'string' }, [
        'Definition',
      ])
    ).toThrow('field unplaced has no section')
  })
  it('maps fields without a same-named section to their listed section', () => {
    const endpoint = DOCS_TEMPLATES.endpoint.fields
    expect(endpoint.find((f) => f.name === 'permissions')?.section).toBe(
      'Authentication'
    )
    expect(endpoint.find((f) => f.name === 'responses')?.section).toBe(
      'Responses'
    )
  })
  it('describes endpoint permissions and record reach separately', () => {
    const fields = DOCS_TEMPLATES.endpoint.fields
    expect(fields).toContainEqual(
      expect.objectContaining({ name: 'permissions', type: 'string[]' })
    )
    expect(fields).toContainEqual(
      expect.objectContaining({ name: 'dataScope', type: 'string' })
    )
    expect(fields.some((field) => field.name === 'scopes')).toBe(false)
  })
  it.each([
    [
      'metric',
      ['key', 'owner', 'category', 'unit', 'dataScope', 'definition', 'source'],
    ],
    [
      'analytics-report',
      [
        'key',
        'owner',
        'category',
        'dataScope',
        'columns',
        'filters',
        'definition',
        'source',
      ],
    ],
  ] as const)(
    'defines the %s reference contract without creating an entity',
    (kind, names) => {
      expect(DOCS_TEMPLATES[kind].mode).toBe('reference')
      expect(DOCS_TEMPLATES[kind].fields.map((field) => field.name)).toEqual(
        names
      )
      expect(DOCS_UNIT_ENTITY_SHAPE[kind]).toEqual({ attachesTo: 'owner' })
      expect(docsUnitKey(kind, 'apps/api', 'billing.sales')).toBe(
        `${kind}:apps/api/billing.sales`
      )
      expect(
        docsWriteUnitsInputSchema.safeParse({
          batchId: 'statistics',
          units: [
            {
              unitKey: `${kind}:apps/api/billing.sales`,
              kind,
              title: 'Sales',
              summary: 'Sales',
              fields: {},
              sections: [{ heading: 'Definition', markdown: 'Sales' }],
              sources: [{ path: 'apps/api/src/metrics/sales.ts' }],
              confidence: 'observed',
            },
          ],
        }).success
      ).toBe(true)
    }
  )
  it('maps every page and container to its software entity behavior', () => {
    expect(Object.keys(DOCS_UNIT_ENTITY_SHAPE).sort()).toEqual(
      [...DOCS_UNIT_KINDS].sort()
    )
    expect(DOCS_UNIT_ENTITY_SHAPE.job).toEqual({
      creates: { kind: 'worker', profile: 'worker-job' },
    })
    expect(DOCS_UNIT_ENTITY_SHAPE.config).toEqual({ attachesTo: 'owner' })
    expect(Object.keys(SOFTWARE_CONTAINER_SHAPE).sort()).toEqual(
      [...DOCS_PROJECT_TYPES].sort()
    )
  })
  it.each(DOCS_UNIT_KINDS)(
    '%s has concrete fields, sections and a compact prompt',
    (kind) => {
      const t = DOCS_TEMPLATES[kind]
      expect(t.fields.length).toBeGreaterThan(0)
      expect(t.sections.length).toBeGreaterThan(0)
      expect(DOCS_PAGE_MODES).toContain(t.mode)
      expect(t.fields.every((f) => f.name && f.type && f.description)).toBe(
        true
      )
      for (const field of t.fields) {
        expect(DOCS_DEPTHS).toContain(field.level)
        expect(field.description.trim()).not.toBe('')
        expect(field.description).not.toMatch(/observed .* contract/i)
      }
      // Served only for the kinds a change touches; described fields guide
      // less capable agents, so they get a larger budget than bare types.
      const described = t.fields.some(
        (f) => !f.description.endsWith('state unknowns explicitly.')
      )
      expect(compactDocsTemplate(kind).length).toBeLessThanOrEqual(
        described ? 2400 : 700
      )
    }
  )
  it('defines the sixteen-field feature template and filters compact templates by depth', () => {
    const feature = DOCS_TEMPLATES.feature
    expect(feature.fields).toHaveLength(16)
    expect(
      feature.fields.filter((f) => f.level === 'basic').map((f) => f.name)
    ).toEqual(['purpose', 'actors', 'entryPoints', 'behaviour'])
    expect(feature.fields.find((f) => f.name === 'checkItWorks')?.level).toBe(
      'extensive'
    )
    const compactBasic = compactDocsTemplate('feature', 'basic')
    const listedFields = compactBasic
      .split('\n')
      .filter((line) => line.startsWith('- '))
    expect(listedFields).toHaveLength(4)
    expect(listedFields.map((line) => line.slice(2).split(':')[0])).toEqual([
      'purpose',
      'actors',
      'entryPoints',
      'behaviour',
    ])
  })
  it('maps every project type in DOCS_INTERFACE_KINDS to valid page kinds', () => {
    expect(Object.keys(DOCS_INTERFACE_KINDS).sort()).toEqual(
      [...DOCS_PROJECT_TYPES].sort()
    )
    for (const kinds of Object.values(DOCS_INTERFACE_KINDS)) {
      expect(kinds.length).toBeGreaterThan(0)
      for (const kind of kinds) expect(DOCS_UNIT_KINDS).toContain(kind)
    }
  })
  it('preserves a stable kind:container/name identity', () => {
    expect(docsUnitKey('endpoint', 'apps/api', 'users')).toBe(
      'endpoint:apps/api/users'
    )
    expect(docsUnitKey('module', '.', 'index')).toBe('module:./index')
    expect(docsUnitKey('module', 'apps\\api/', 'users')).toBe(
      'module:apps/api/users'
    )
  })
  it('rejects oversized batches and mismatched keys', () => {
    const unit = {
      unitKey: 'module:./test',
      kind: 'module',
      title: 'Test',
      summary: 'Test',
      fields: {},
      sections: [{ heading: 'Usage', markdown: 'Example' }],
      sources: [{ path: 'test.ts' }],
      confidence: 'observed',
    }
    expect(
      docsWriteUnitsInputSchema.safeParse({ batchId: 'b', units: [unit] })
        .success
    ).toBe(true)
    expect(
      docsWriteUnitsInputSchema.safeParse({
        batchId: 'b',
        units: Array.from({ length: 9 }, (_, i) => ({
          ...unit,
          unitKey: `module:./test${i}`,
        })),
      }).success
    ).toBe(false)
    expect(
      docsWriteUnitsInputSchema.safeParse({
        batchId: 'b',
        units: [{ ...unit, unitKey: 'endpoint:./test' }],
      }).success
    ).toBe(false)
  })
})

describe('doc sets', () => {
  it('lists the sets in reading order with their labels', () => {
    expect(DOCS_SETS.map((set) => set.key)).toEqual([...DOCS_SET_KEYS])
    expect(DOCS_SETS.map((set) => set.label)).toEqual([
      'Overview',
      'Get started',
      'Guides',
      'Knowledge base',
      'API reference',
      'SDK reference',
      'CLI reference',
      'MCP tools',
      'Configuration',
      'Metrics and reports',
      'Changelog',
      'For maintainers',
    ])
    expect(DOCS_SETS.filter((set) => set.reference).map((s) => s.key)).toEqual([
      'api-reference',
      'sdk-reference',
      'cli-reference',
      'mcp-tools',
    ])
  })
  it.each(DOCS_UNIT_KINDS)('maps the %s kind to exactly one set', (kind) => {
    expect(DOCS_SETS.filter((set) => set.kinds.includes(kind))).toHaveLength(1)
    expect(docsSetForPage({ unitKind: kind, generator: null })).not.toBeNull()
  })
  it.each(DOC_GENERATOR_NAMES)(
    'maps the %s generator to exactly one set',
    (generator) => {
      expect(
        DOCS_SETS.filter((set) => set.generators.includes(generator))
      ).toHaveLength(1)
      expect(docsSetForPage({ unitKind: null, generator })).not.toBeNull()
    }
  )
  it('places a generated page by its generator, not its kind', () => {
    expect(docsSetForPage({ unitKind: 'module', generator: 'openapi' })).toBe(
      'api-reference'
    )
    expect(docsSetForPage({ unitKind: 'job', generator: null })).toBe(
      'internals'
    )
  })
  it('returns null for a page with neither a kind nor a generator', () => {
    expect(docsSetForPage({ unitKind: null, generator: null })).toBeNull()
  })
})

describe('missingDocsFields', () => {
  it('returns no missing fields when basic overview fields are present at basic depth', () => {
    expect(
      missingDocsFields(
        'overview',
        { purpose: 'x', users: ['a'], capabilities: ['b'] },
        'basic'
      )
    ).toEqual([])
  })

  it('reports standard overview fields when only basic fields are present at standard depth', () => {
    expect(
      missingDocsFields(
        'overview',
        { purpose: 'x', users: ['a'], capabilities: ['b'] },
        'standard'
      )
    ).toEqual(['parts', 'dependsOn', 'ownsData', 'quickstart', 'boundaries'])
  })

  it.each(['unknown', 'TBD', '', '  ', null, undefined])(
    'treats %j as a missing field value',
    (placeholder) => {
      expect(
        missingDocsFields(
          'overview',
          { purpose: placeholder, users: ['a'], capabilities: ['b'] },
          'basic'
        )
      ).toEqual(['purpose'])
    }
  )

  it('accepts an empty array for endpoint.permissions on a public route', () => {
    const missing = missingDocsFields(
      'endpoint',
      {
        method: 'GET',
        path: '/health',
        auth: 'public',
        permissions: [],
        dataScope: 'public',
        params: [],
        requestBody: { type: 'none' },
        responses: { 200: { ok: 'boolean' } },
        errors: [],
        sideEffects: [],
      },
      'standard'
    )
    expect(missing).not.toContain('permissions')
    expect(missing).toEqual([])
  })

  it('treats "See fields." as missing at extensive depth while standard does not', () => {
    const fields = {
      purpose: 'See fields.',
      users: ['a'],
      capabilities: ['b'],
      parts: ['p'],
      dependsOn: ['d'],
      ownsData: ['o'],
      quickstart: 'pnpm dev',
      boundaries: ['none'],
      status: 'in production',
    }
    expect(missingDocsFields('overview', fields, 'standard')).toEqual([])
    expect(missingDocsFields('overview', fields, 'extensive')).toEqual([
      'purpose',
    ])
  })

  it('exports placeholder detection and D34 change-note phrases', () => {
    expect(isDocsPlaceholder('')).toBe(true)
    expect(isDocsPlaceholder('{}')).toBe(true)
    expect(isDocsPlaceholder('See fields.')).toBe(true)
    expect(isDocsPlaceholder('See the parameters section above.')).toBe(true)
    expect(
      isDocsPlaceholder(
        'See the authentication guide when configuring organization-scoped service tokens for automated callers in production.'
      )
    ).toBe(false)
    expect(DOCS_CHANGE_NOTE_PHRASES).toEqual(
      expect.arrayContaining([
        'as before',
        'unchanged by this change',
        'this change',
        'this phase',
        'in this PR',
        'PR #',
        'previously',
        'implementation in progress',
        'remain unfinished',
      ])
    )
  })
})

