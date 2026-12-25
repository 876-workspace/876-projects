import { z } from 'zod'
import type { ViewGroup, ViewSort } from './schemas.js'

/** Only execution fields travel to the owning API; paging and presentation stay outside. */
export type CollectionQuery = {
  view: string
  filter?: ViewGroup
  sort?: ViewSort
  group?: string
  q?: string
}

export function buildCollectionQuery(
  controller: {
    apiView: string
    apiFilter?: ViewGroup
    apiSort?: ViewSort
    activeGroupBy?: string | null
  },
  q?: string
): CollectionQuery {
  const search = q?.trim()
  return {
    view: controller.apiView,
    ...(controller.apiFilter === undefined
      ? {}
      : { filter: controller.apiFilter }),
    ...(controller.apiSort === undefined ? {} : { sort: controller.apiSort }),
    ...(controller.activeGroupBy ? { group: controller.activeGroupBy } : {}),
    ...(search ? { q: search } : {}),
  }
}

export const collectionNeighboursSchema = z.strictObject({
  previousId: z.string().nullable(),
  nextId: z.string().nullable(),
  position: z.number().int().positive().nullable(),
  total: z.number().int().nonnegative(),
  stillInView: z.boolean(),
})
export type CollectionNeighbours = z.infer<typeof collectionNeighboursSchema>
