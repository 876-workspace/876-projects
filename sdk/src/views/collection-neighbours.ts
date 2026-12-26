import type { CollectionNeighbours } from './collection-query.js'
/** The API's query fragments; only their shape matters here. */
type PrismaWhere = Record<string, unknown>
type PrismaOrderBy = Record<string, unknown>

/** Reverse an order, including explicit null placement, for a backwards keyset seek. */
export function reverseCollectionOrder(
  orderBy: PrismaOrderBy[]
): PrismaOrderBy[] {
  function reverse(value: unknown): unknown {
    if (value === 'asc') return 'desc'
    if (value === 'desc') return 'asc'
    if (value === 'last') return 'first'
    if (value === 'first') return 'last'
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, part]) => [key, reverse(part)])
      )
    }
    return value
  }
  return orderBy.map((order) => reverse(order) as PrismaOrderBy)
}

export type CollectionSeek = {
  where: PrismaWhere
  cursor: { id: string }
  orderBy: PrismaOrderBy[]
}

export async function findCollectionNeighbours({
  where,
  orderBy,
  id,
  count,
  first,
}: {
  /** Exactly the same authorized predicate as the list, without its page. */
  where: PrismaWhere
  /** The list order, including the unique ID tie-break. */
  orderBy: PrismaOrderBy[]
  id: string
  count: (args: { where: PrismaWhere } | CollectionSeek) => Promise<number>
  first: (args: CollectionSeek) => Promise<{ id: string } | null>
}): Promise<CollectionNeighbours> {
  const [total, member] = await Promise.all([
    count({ where }),
    count({ where: { AND: [where, { id }] } }),
  ])
  // Never seek from a row outside the authorized result, even as an anchor.
  if (!member)
    return {
      previousId: null,
      nextId: null,
      position: null,
      total,
      stillInView: false,
    }

  // Prisma cursors are inclusive. Exclude the anchor in the predicate rather
  // than using an offset; the engine still derives the sort tuple by unique ID.
  const range = { AND: [where, { id: { not: id } }] }
  const forward = { where: range, cursor: { id }, orderBy }
  const backward = { ...forward, orderBy: reverseCollectionOrder(orderBy) }
  const [previous, next, preceding] = await Promise.all([
    first(backward),
    first(forward),
    count(backward),
  ])
  return {
    previousId: previous?.id ?? null,
    nextId: next?.id ?? null,
    position: preceding + 1,
    total,
    stillInView: true,
  }
}
