import { describe, expect, it } from 'vitest'
import {
  docsAliasSchema,
  docsGeneratedSourceSchema,
  defaultDocsProjectConfig,
  docsProjectConfigInputSchema,
  docsProjectConfigSchema,
  docsPageReleaseSchema,
  docsRevisionSectionSchema,
  docsSearchDocumentSchema,
  isReservedDocsPageKey,
} from './docs.js'

describe('docs contracts', () => {
  it('composes validated project category defaults without duplicate groups', () => {
    const input = docsProjectConfigInputSchema.parse({
      archetypes: ['api-first', 'sdk', 'api-first'],
    })
    const config = defaultDocsProjectConfig(input.archetypes, 123)
    expect(config.archetypes).toEqual(['api-first', 'sdk'])
    expect(new Set(config.categoryGroups).size).toBe(
      config.categoryGroups.length
    )
    expect(config.categoryGroups).toContain('API reference')
    expect(config.categoryGroups).toContain('Migration')
    expect(docsProjectConfigSchema.parse(config)).toEqual(config)
    expect(() =>
      docsProjectConfigInputSchema.parse({ archetypes: [] })
    ).toThrow()
  })

  it('rejects persisted category groups that do not match archetypes', () => {
    expect(() =>
      docsProjectConfigSchema.parse({
        object: 'projects.docs-project-config',
        archetypes: ['api-first'],
        categoryGroups: ['Start here', 'Unowned category'],
        updatedAt: 1,
      })
    ).toThrow()
  })
})

describe('reserved page keys', () => {
  it.each(['maintain', 'new', 'revisions/1', 'products/x', 'sets/guides'])(
    'reserves %s',
    (key) => expect(isReservedDocsPageKey(key)).toBe(true)
  )
  it.each([
    'api/errors',
    'newsletter',
    'unit-abc',
    'guides/maintain',
    'docs-home',
  ])('allows %s', (key) => expect(isReservedDocsPageKey(key)).toBe(false))
})
