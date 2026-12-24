import { describe, expect, it } from 'vitest'
import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  compactDocsTemplate,
  compactDocsTemplateFields,
  DOCS_FIELD_TIERS,
  defineDocsTemplate,
  docsUnitKey,
  DOCS_SETS,
  docsSetForPage,
  DOCS_DEPTHS,
  docsDepthRank,
  DOCS_CHANGE_NOTE_PHRASES,
  isDocsPlaceholder,
  missingDocsFields,
} from './docs-templates.js'
import { DOC_GENERATOR_NAMES } from './doc-generator-contracts.js'
import { DOCS_PAGE_MODES } from './types/docs.js'
import {
  docsUnitInputSchema,
  docsWriteUnitsInputSchema,
} from './types/docs-units.js'
import {
  DOCS_PAGE_EXAMPLES,
  DOCS_PAGE_SHAPES,
  DOCS_WRITE_CHECKLIST,
} from './docs-page-shapes.js'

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
      template.fields
        .filter((field) => !field.optional)
        .map(({ name, level, description }) => ({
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
    // D10: auth renders as one sentence under the lede, so it and the
    // permission keys sit with the request, not under their own heading.
    expect(endpoint.find((f) => f.name === 'permissions')?.section).toBe(
      'Request'
    )
    expect(endpoint.find((f) => f.name === 'responses')?.section).toBe(
      'Returns'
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
      // Phase 0: the budget holds the field list only; the verbatim shape,
      // example and checklist are added outside it.
      expect(compactDocsTemplateFields(kind).length).toBeLessThanOrEqual(
        described ? 2400 : 700
      )
    }
  )
  it('defines the sixteen-field feature template and filters compact templates by depth', () => {
    const feature = DOCS_TEMPLATES.feature
    expect(feature.fields.filter((f) => !f.optional)).toHaveLength(16)
    expect(
      feature.fields.filter((f) => f.level === 'basic').map((f) => f.name)
    ).toEqual(['purpose', 'actors', 'entryPoints', 'behaviour'])
    expect(feature.fields.find((f) => f.name === 'checkItWorks')?.level).toBe(
      'extensive'
    )
    const compactBasic = compactDocsTemplateFields('feature', 'basic')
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

describe('field tiers and labels (D05)', () => {
  it.each(DOCS_UNIT_KINDS)('%s: every field has a tier and a label', (kind) => {
    for (const field of DOCS_TEMPLATES[kind].fields) {
      expect(DOCS_FIELD_TIERS).toContain(field.tier)
      expect(field.label?.trim()).toBeTruthy()
    }
  })
})

describe('page shapes (D10)', () => {
  it('keeps an old business-rule page with only the old fields complete and placed', () => {
    const old = {
      purpose: 'Decides when an overdue invoice gets a reminder.',
      rule: 'An unpaid invoice three days past due gets a reminder.',
      status: 'observed',
      inputs: [{ name: 'dueDate', type: 'date', source: 'invoice' }],
      outcome: 'A reminder email.',
      formula: 'none',
      triggers: ['Daily at 08:00'],
      enforcedAt: ['apps/api/src/reminders.ts#evaluate'],
      openQuestions: ['Should weekends count?'],
    }
    expect(missingDocsFields('business-rule', old, 'standard')).toEqual([])
    const sections = new Set(DOCS_TEMPLATES['business-rule'].sections)
    for (const field of DOCS_TEMPLATES['business-rule'].fields)
      expect(sections.has(field.section)).toBe(true)
  })
  it('never counts the optional page metadata as missing', () => {
    expect(
      missingDocsFields('endpoint', {}, 'extensive').some((name) =>
        ['sidebarLabel', 'audience'].includes(name)
      )
    ).toBe(false)
    expect(missingDocsFields('business-rule', {}, 'extensive')).not.toContain(
      'regions'
    )
  })
  it('returns the verbatim shape, example and checklist before the field list', () => {
    const text = compactDocsTemplate('business-rule', 'standard')
    expect(text).toContain(DOCS_PAGE_SHAPES['business-rule']!)
    expect(text).toContain(DOCS_PAGE_EXAMPLES['business-rule']!)
    expect(text).toContain(DOCS_WRITE_CHECKLIST)
    expect(text).toContain('Shape of a business-rule page:')
    expect(text).toContain('Good business-rule page:')
    expect(text).toContain('Bad business-rule page (do not write like this):')
    expect(text).toContain(
      'Before you call the docs.write workflow, check each page:'
    )
    expect(
      text.endsWith(compactDocsTemplateFields('business-rule', 'standard'))
    ).toBe(true)
    expect(text.indexOf('Shape of')).toBeLessThan(
      text.indexOf('Good business-rule')
    )
    expect(text.indexOf('Good business-rule')).toBeLessThan(
      text.indexOf('Before you call the docs.write workflow')
    )
  })
  it('returns the checklist but no example for kinds without one', () => {
    const text = compactDocsTemplate('integration')
    expect(text).toContain(DOCS_PAGE_SHAPES.integration!)
    expect(text).toContain(DOCS_WRITE_CHECKLIST)
    expect(text).not.toContain('Good ')
    expect(compactDocsTemplate('feature')).toContain(DOCS_WRITE_CHECKLIST)
  })
})

describe('page metadata in fields (D06, D07, D15)', () => {
  const unit = (kind: string, fields: Record<string, unknown>) => ({
    unitKey: `${kind}:apps/api/thing`,
    kind,
    title: 'Retrieve fleet status',
    summary: 'Returns the status of every agent machine.',
    fields,
    sections: [{ heading: 'Request', markdown: 'x' }],
    sources: [{ path: 'apps/api/src/thing.ts' }],
    confidence: 'observed',
  })
  it('accepts a sidebarLabel up to 35 characters and refuses a longer one', () => {
    expect(
      docsUnitInputSchema.safeParse(
        unit('endpoint', { sidebarLabel: 'x'.repeat(35) })
      ).success
    ).toBe(true)
    const result = docsUnitInputSchema.safeParse(
      unit('endpoint', { sidebarLabel: 'x'.repeat(36) })
    )
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['fields', 'sidebarLabel'])
  })
  it('accepts ISO country codes or all for regions', () => {
    expect(
      docsUnitInputSchema.safeParse(
        unit('business-rule', { regions: ['JM', 'TT'] })
      ).success
    ).toBe(true)
    expect(
      docsUnitInputSchema.safeParse(unit('business-rule', { regions: ['all'] }))
        .success
    ).toBe(true)
    expect(
      docsUnitInputSchema.safeParse(
        unit('business-rule', { regions: ['Jamaica'] })
      ).success
    ).toBe(false)
  })
  it('accepts audience only on endpoint pages', () => {
    expect(
      docsUnitInputSchema.safeParse(unit('endpoint', { audience: 'internal' }))
        .success
    ).toBe(true)
    expect(
      docsUnitInputSchema.safeParse(unit('endpoint', { audience: 'everyone' }))
        .success
    ).toBe(false)
    expect(
      docsUnitInputSchema.safeParse(unit('workflow', { audience: 'public' }))
        .success
    ).toBe(false)
  })
})

describe('doc sets', () => {
  it('places errors and the error catalog in the error reference, not the API reference', () => {
    expect(docsSetForPage({ unitKind: 'error', generator: null })).toBe(
      'error-reference'
    )
    expect(docsSetForPage({ unitKind: null, generator: 'error-catalog' })).toBe(
      'error-reference'
    )
    const api = DOCS_SETS.find((set) => set.key === 'api-reference')!
    expect(api.kinds).not.toContain('error')
    expect(api.generators).not.toContain('error-catalog')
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
