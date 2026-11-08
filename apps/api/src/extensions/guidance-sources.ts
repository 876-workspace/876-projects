import type { GuidanceEntry } from '@876/projects/guidance'
import { apiExtensions } from './manifest.js'
import type { GuidanceSource } from './types.js'

export type { GuidanceSource } from './types.js'

/**
 * Named build-time extension slot (`guidanceSources`) for guidance that lives
 * outside the Projects database. Community registers none, so resolution uses
 * stored guidance only. Sourced entries are labelled with their `source` id
 * and can never be `mandatory`.
 */
export const guidanceSources: readonly GuidanceSource[] =
  apiExtensions.guidanceSources

export async function sourcedGuidance(context: {
  organizationId: string
  channel: 'stable' | 'canary'
}): Promise<GuidanceEntry[]> {
  return (
    await Promise.all(
      guidanceSources.map(async (source) =>
        (await source.entries(context)).map((entry) => ({
          ...entry,
          source: entry.source ?? source.id,
          revision: {
            ...entry.revision,
            enforcement:
              entry.revision.enforcement === 'mandatory'
                ? 'recommended'
                : entry.revision.enforcement,
          },
        }))
      )
    )
  ).flat()
}
