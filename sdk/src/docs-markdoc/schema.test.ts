import Markdoc from '@markdoc/markdoc'
import { describe, expect, it } from 'vitest'
import {
  ISO_3166_1_ALPHA_2_CODES,
  MARKDOC_ATTRIBUTE_MAX_DEPTH,
  MARKDOC_CONFIG,
  MARKDOC_DISABLED_FUNCTIONS,
  MARKDOC_DISABLED_TAGS,
  MARKDOC_TAG_ATTRIBUTE_SCHEMAS,
  MARKDOC_TAG_NAMES,
  MARKDOC_TAG_REGISTRY,
  isAllowedMarkdocTag,
  isDisabledMarkdocTag,
  isForbiddenMarkdocAttribute,
  parseMarkdoc,
  transformMarkdoc,
} from './index.js'

describe('docs-markdoc schema registry', () => {
  it('registers all 28 allowlisted tags (27 spec §4.2 tags plus built-in table)', () => {
    expect(MARKDOC_TAG_NAMES).toHaveLength(28)
    expect(Object.keys(MARKDOC_TAG_REGISTRY).sort()).toEqual(
      [...MARKDOC_TAG_NAMES].sort()
    )
    expect(Object.keys(MARKDOC_TAG_ATTRIBUTE_SCHEMAS).sort()).toEqual(
      [...MARKDOC_TAG_NAMES].sort()
    )
    for (const tag of MARKDOC_TAG_NAMES) {
      expect(isAllowedMarkdocTag(tag)).toBe(true)
      expect(MARKDOC_TAG_REGISTRY[tag].name).toBe(tag)
      expect(MARKDOC_CONFIG.tags?.[tag]).toBeDefined()
    }
    expect(MARKDOC_ATTRIBUTE_MAX_DEPTH).toBe(8)
  })

  it('disables built-in if, else, partial, slot tags and all built-in functions in MARKDOC_CONFIG', () => {
    for (const disabled of MARKDOC_DISABLED_TAGS) {
      expect(isAllowedMarkdocTag(disabled)).toBe(false)
      expect(isDisabledMarkdocTag(disabled)).toBe(true)
      expect(MARKDOC_CONFIG.tags?.[disabled]).toBeUndefined()
    }
    for (const fn of MARKDOC_DISABLED_FUNCTIONS) {
      expect(MARKDOC_CONFIG.functions?.[fn]).toBeUndefined()
    }
    expect(MARKDOC_CONFIG.variables).toEqual({})
    expect(MARKDOC_CONFIG.partials).toEqual({})

    // Verify raw Markdoc.validate with MARKDOC_CONFIG refuses disabled built-in tags.
    const ifAst = parseMarkdoc('{% if true %}secret{% /if %}')
    const ifErrors = Markdoc.validate(ifAst, MARKDOC_CONFIG)
    expect(ifErrors.some((e) => e.error.id === 'tag-undefined')).toBe(true)

    const partialAst = parseMarkdoc('{% partial file="secret.md" /%}')
    const partialErrors = Markdoc.validate(partialAst, MARKDOC_CONFIG)
    expect(partialErrors.some((e) => e.error.id === 'tag-undefined')).toBe(true)

    const fnAst = parseMarkdoc('{% callout title=equals(1, 1) %}Hi{% /callout %}')
    const fnErrors = Markdoc.validate(fnAst, MARKDOC_CONFIG)
    expect(fnErrors.some((e) => e.error.id === 'function-undefined')).toBe(true)
  })

  it('classifies style, class, and on* as forbidden attributes', () => {
    for (const attr of [
      'style',
      'STYLE',
      'class',
      'onclick',
      'onClick',
      'onload',
      'onerror',
      'onMouseOver',
    ]) {
      expect(isForbiddenMarkdocAttribute(attr), attr).toBe(true)
    }
    for (const attr of ['id', 'title', 'type', 'owner', 'operationId', 'for']) {
      expect(isForbiddenMarkdocAttribute(attr), attr).toBe(false)
    }
  })

  it('applies spec §4.2 default attribute values in Zod schemas', () => {
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.endpoint.parse({
        method: 'POST',
        path: '/v1/customers',
        auth: 'Secret API key',
      })
    ).toEqual({
      method: 'POST',
      path: '/v1/customers',
      auth: 'Secret API key',
      audience: 'public',
      deprecated: false,
    })

    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.method.parse({
        name: 'customers.create',
        signature: 'client.customers.create(params): Promise<Customer>',
      })
    ).toMatchObject({ kind: 'sdk', async: false, deprecated: false })

    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.attribute.parse({
        name: 'email',
        type: 'string',
      })
    ).toMatchObject({
      required: false,
      nullable: false,
      expandable: false,
      includable: false,
      secondary: false,
      secret: false,
      pii: false,
      deprecated: false,
    })

    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS.errors.parse({})).toEqual({
      title: 'Errors',
      searchable: false,
    })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.error.parse({ code: 'x/y' })
    ).toMatchObject({ retryable: false, state: 'active' })
    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS['code-tabs'].parse({})).toEqual({
      syncKey: 'codeLanguage',
    })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.code.parse({ language: 'ts' })
    ).toMatchObject({ kind: 'snippet', panel: 'inline', variant: 'default' })
    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS.callout.parse({})).toEqual({
      type: 'note',
    })
    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS.steps.parse({})).toEqual({
      variant: 'numbered',
    })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.step.parse({ title: 'Run it' })
    ).toMatchObject({ expanded: true, destructive: false })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.state.parse({ id: 'draft', label: 'Draft' })
    ).toMatchObject({ terminal: false })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.transition.parse({
        from: 'draft',
        to: 'open',
        event: 'Finalize',
      })
    ).toMatchObject({ allowed: true })
    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS['side-effects'].parse({})).toEqual({
      title: 'Side effects',
      async: false,
    })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.source.parse({ path: 'apps/api/src/a.ts' })
    ).toMatchObject({ role: 'owner' })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.decision.parse({ id: 'D03' })
    ).toMatchObject({ status: 'accepted' })
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS['sequence-step'].parse({
        from: 'a',
        to: 'b',
        label: 'Call',
      })
    ).toMatchObject({ sync: true })
    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS['under-the-hood'].parse({})).toEqual({
      title: 'Under the hood',
      layer: 'internals',
      defaultOpen: false,
    })
    expect(MARKDOC_TAG_ATTRIBUTE_SCHEMAS['used-by'].parse({})).toEqual({
      title: 'Used by',
    })
  })

  it('validates ISO 3166-1 alpha-2 codes in callout.region and rule.regions (accepts JM and all, refuses XX and ZZ)', () => {
    expect(ISO_3166_1_ALPHA_2_CODES).toHaveLength(249)
    expect(new Set(ISO_3166_1_ALPHA_2_CODES).size).toBe(249)
    expect(ISO_3166_1_ALPHA_2_CODES).toContain('JM')
    expect(ISO_3166_1_ALPHA_2_CODES).not.toContain('XX')
    expect(ISO_3166_1_ALPHA_2_CODES).not.toContain('ZZ')

    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.callout.safeParse({
        type: 'regional',
        region: 'JM',
      }).success
    ).toBe(true)
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.callout.safeParse({
        type: 'regional',
        region: 'XX',
      }).success
    ).toBe(false)

    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.rule.safeParse({
        id: 'r1',
        name: 'Tax',
        status: 'specified',
        regions: ['JM', 'all'],
      }).success
    ).toBe(true)
    expect(
      MARKDOC_TAG_ATTRIBUTE_SCHEMAS.rule.safeParse({
        id: 'r1',
        name: 'Tax',
        status: 'specified',
        regions: ['ZZ'],
      }).success
    ).toBe(false)
  })

  it('transforms valid Markdoc tags and built-in table into serializable RenderableTreeNodes', () => {
    const doc = [
      '{% callout type="caution" title="Blast radius" %}',
      'Deleting removes saved payment methods.',
      '{% /callout %}',
      '',
      '{% table %}',
      '* Code',
      '* Meaning',
      '---',
      '* 0',
      '* Success',
      '{% /table %}',
    ].join('\n')

    const tree = transformMarkdoc(doc)
    expect(Markdoc.Tag.isTag(tree)).toBe(true)
    if (!Markdoc.Tag.isTag(tree)) return
    const [callout, table] = tree.children
    expect(Markdoc.Tag.isTag(callout) && callout.name).toBe('Callout')
    expect(Markdoc.Tag.isTag(table) && table.name).toBe('table')
    // Must be cleanly JSON-serializable for RSC -> client transport (spec §4.1).
    expect(() => JSON.stringify(tree)).not.toThrow()
  })
})
