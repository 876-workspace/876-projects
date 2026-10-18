import { describe, expect, it } from 'vitest'
import {
  archetypeForProfile,
  composeCategoryGroups,
  DEFAULT_ARCHETYPE_GROUPS,
  DOCS_ARCHETYPES,
  docsArchetypeSchema,
} from './docs-archetypes'

describe('docs-archetypes', () => {
  it('validates each archetype against schema', () => {
    for (const archetype of DOCS_ARCHETYPES) {
      expect(docsArchetypeSchema.parse(archetype)).toBe(archetype)
    }
  })

  it('defines the required default groups for every archetype', () => {
    expect(DEFAULT_ARCHETYPE_GROUPS['api-first']).toEqual([
      'Start here',
      'Guides',
      'API reference',
      'Events and webhooks',
      'Errors',
      'Changelog',
    ])

    expect(DEFAULT_ARCHETYPE_GROUPS['ui-first']).toEqual([
      'Start here',
      'Using the app',
      'Concepts',
      'Settings and permissions',
      'Troubleshooting',
    ])

    expect(DEFAULT_ARCHETYPE_GROUPS.service).toEqual([
      'Overview',
      'Architecture',
      'Runbooks',
      'Dependencies',
      'Operations',
    ])

    expect(DEFAULT_ARCHETYPE_GROUPS.cli).toEqual([
      'Install',
      'Commands',
      'Configuration',
      'Recipes',
    ])

    expect(DEFAULT_ARCHETYPE_GROUPS.sdk).toEqual([
      'Install',
      'Quickstart',
      'API reference',
      'Guides',
      'Migration',
    ])

    expect(DEFAULT_ARCHETYPE_GROUPS.desktop).toEqual([
      'Install and update',
      'Features',
      'Settings',
      'Troubleshooting',
      'Release notes',
    ])

    expect(DEFAULT_ARCHETYPE_GROUPS['projects-app']).toEqual([
      'Start here',
      'Product',
      'Workflows',
      'Developer',
      'Operations',
      'Architecture',
    ])
  })

  it('maps software profiles to matching archetypes', () => {
    expect(archetypeForProfile('http-api')).toBe('api-first')
    expect(archetypeForProfile('ui-surface')).toBe('ui-first')
    expect(archetypeForProfile('product-feature')).toBe('ui-first')
    expect(archetypeForProfile('service-runtime')).toBe('service')
    expect(archetypeForProfile('worker-job')).toBe('service')
    expect(archetypeForProfile('cli')).toBe('cli')
    expect(archetypeForProfile('tool-contract')).toBe('cli')
    expect(archetypeForProfile('sdk-library')).toBe('sdk')
  })

  it('composes category groups across multiple archetypes without duplicates', () => {
    const composed = composeCategoryGroups(['api-first', 'service'])
    // Both define their groups, but no duplicates exist
    expect(new Set(composed).size).toBe(composed.length)
    expect(composed).toContain('Start here')
    expect(composed).toContain('API reference')
    expect(composed).toContain('Architecture')
    expect(composed).toContain('Operations')
  })

  it('defaults to projects-app groups when empty list is provided', () => {
    expect(composeCategoryGroups([])).toEqual(
      DEFAULT_ARCHETYPE_GROUPS['projects-app']
    )
  })
})
