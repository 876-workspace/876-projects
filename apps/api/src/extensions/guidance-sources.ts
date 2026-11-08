import type { GuidanceEntry } from '@876/projects/guidance'

/**
 * Named build-time extension slot (`guidanceSources`) for guidance that lives
 * outside the Projects database, such as a hosted distribution's curated Labs
 * announcements. Community registers none, so `guidanceSources` is empty and
 * resolution uses stored guidance only. Sourced entries are labelled with
 * their `source` id and can never be `mandatory`.
 */
export type GuidanceSource = {
  /** Stable identifier, used for attribution and diagnostics. */
  id: string
  /** Published entries visible to the organization on the channel. */
  entries(context: {
    organizationId: string
    channel: 'stable' | 'canary'
  }): Promise<GuidanceEntry[]>
}

export const guidanceSources: GuidanceSource[] = []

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
