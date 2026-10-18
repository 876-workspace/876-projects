import { z } from 'zod'
import type { SoftwareProfile } from './types/software'

export const DOCS_ARCHETYPES = [
  'api-first',
  'ui-first',
  'service',
  'cli',
  'sdk',
  'desktop',
  'projects-app',
] as const

export type DocsArchetype = (typeof DOCS_ARCHETYPES)[number]
export const docsArchetypeSchema = z.enum(DOCS_ARCHETYPES)

export const DEFAULT_ARCHETYPE_GROUPS: Record<
  DocsArchetype,
  readonly string[]
> = {
  'api-first': [
    'Start here',
    'Guides',
    'API reference',
    'Events and webhooks',
    'Errors',
    'Changelog',
  ],
  'ui-first': [
    'Start here',
    'Using the app',
    'Concepts',
    'Settings and permissions',
    'Troubleshooting',
  ],
  service: [
    'Overview',
    'Architecture',
    'Runbooks',
    'Dependencies',
    'Operations',
  ],
  cli: ['Install', 'Commands', 'Configuration', 'Recipes'],
  sdk: ['Install', 'Quickstart', 'API reference', 'Guides', 'Migration'],
  desktop: [
    'Install and update',
    'Features',
    'Settings',
    'Troubleshooting',
    'Release notes',
  ],
  'projects-app': [
    'Start here',
    'Product',
    'Workflows',
    'Developer',
    'Operations',
    'Architecture',
  ],
} as const

/**
 * Maps a software entity profile to its closest application documentation archetype.
 */
export function archetypeForProfile(profile: SoftwareProfile): DocsArchetype {
  switch (profile) {
    case 'http-api':
      return 'api-first'
    case 'ui-surface':
    case 'product-feature':
      return 'ui-first'
    case 'service-runtime':
    case 'worker-job':
      return 'service'
    case 'cli':
    case 'tool-contract':
      return 'cli'
    case 'sdk-library':
      return 'sdk'
    case 'data-model':
    case 'config':
    case 'workflow':
    case 'generic':
    default:
      return 'service'
  }
}

/**
 * Composes default documentation groups across one or more project archetypes
 * without duplicating groups or introducing competing canonical trees.
 */
export function composeCategoryGroups(
  archetypes: readonly DocsArchetype[]
): string[] {
  if (archetypes.length === 0)
    return [...DEFAULT_ARCHETYPE_GROUPS['projects-app']]
  const result: string[] = []
  const seen = new Set<string>()

  for (const archetype of archetypes) {
    const groups = DEFAULT_ARCHETYPE_GROUPS[archetype] ?? []
    for (const group of groups) {
      if (!seen.has(group)) {
        seen.add(group)
        result.push(group)
      }
    }
  }

  return result
}
