import type { GuidanceEntry } from '@876/projects/guidance'
import { createCustomersGuidanceSource } from '../modules/customers/guidance-source.js'
import { createDeliveryLibraryGuidanceSource } from '../modules/delivery-library/guidance-source.js'
import { apiExtensions } from './manifest.js'
import type { GuidanceSource } from './types.js'

export type { GuidanceSource } from './types.js'

const builtInGuidanceSources: readonly GuidanceSource[] = [
  createDeliveryLibraryGuidanceSource(),
  createCustomersGuidanceSource(),
]
const builtInGuidanceSourceIds = new Set(
  builtInGuidanceSources.map((source) => source.id)
)

/**
 * Built-in and build-time extension guidance sources (`guidanceSources`) for
 * guidance that lives outside the Projects database. Sourced entries are
 * labelled with their `source` id and can never be `mandatory`.
 */
export const guidanceSources: readonly GuidanceSource[] = [
  ...builtInGuidanceSources,
  ...apiExtensions.guidanceSources.filter(
    (source) => !builtInGuidanceSourceIds.has(source.id)
  ),
]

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
