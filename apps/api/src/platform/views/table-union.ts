import type { PrismaWhere } from './compile.js'

type Table = {
  // Prisma's own argument types differ for each model.
  findMany: (args: never) => PromiseLike<unknown>
  count: (args: never) => PromiseLike<unknown>
  groupBy: (args: never) => PromiseLike<unknown>
}

type Order = Record<string, 'asc' | 'desc'>
type FindArgs = { where?: PrismaWhere; orderBy?: Order[]; take?: number }
type Row = Record<string, unknown>

/** Matches no row. */
const NOTHING: PrismaWhere = { id: { in: [] } }

/**
 * Two or more tables that people read as one list. A column that the tables
 * name each their own way has one name here and is translated for each; a
 * condition that differs altogether holds one version for each kind. Every
 * read asks every table. Dates to sort by must always have a value.
 */
export function tableUnion<Kind extends string>(
  tables: Record<
    Kind,
    { table: () => Table; columns?: Readonly<Record<string, string>> }
  >
) {
  const PER_KIND = Symbol('per kind')
  const kinds = Object.keys(tables) as Kind[]

  const perKind = (conditions: Record<Kind, PrismaWhere>): PrismaWhere =>
    ({ [PER_KIND]: conditions }) as unknown as PrismaWhere

  const only = (kind: Kind): PrismaWhere =>
    perKind(
      Object.fromEntries(
        kinds.map((other) => [other, other === kind ? {} : NOTHING])
      ) as Record<Kind, PrismaWhere>
    )

  const columnOf = (kind: Kind, column: string) =>
    tables[kind].columns?.[column] ?? column

  /** The part of a condition that is about one of the tables. */
  function forKind(kind: Kind, value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => forKind(kind, item))
    if (typeof value !== 'object' || value === null) return value
    if (PER_KIND in value)
      return forKind(
        kind,
        (value as { [PER_KIND]: Record<Kind, PrismaWhere> })[PER_KIND][kind]
      )
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        columnOf(kind, key),
        forKind(kind, item),
      ])
    )
  }

  const model = {
    async findMany({ where = {}, orderBy = [], take }: FindArgs) {
      const sorted = orderBy.flatMap((order) => Object.entries(order))[0]
      const pages = await Promise.all(
        kinds.map(async (kind) => {
          const column = sorted && columnOf(kind, sorted[0])
          const rows = (await tables[kind].table().findMany({
            where: forKind(kind, where),
            orderBy: forKind(kind, orderBy),
            select: { id: true, ...(column ? { [column]: true } : {}) },
            take,
          } as never)) as Row[]
          return rows.map((row) => ({
            id: row.id as string,
            by: (column ? row[column] : row.id) as string | bigint,
          }))
        })
      )
      const direction = sorted?.[1] === 'desc' ? -1 : 1
      // Each table keeps its own order, so a tie never moves between two pages.
      const rows = pages
        .flat()
        .sort((a, b) => (a.by === b.by ? 0 : a.by < b.by ? -1 : 1) * direction)
      return take === undefined ? rows : rows.slice(0, take)
    },
    async count({ where = {} }: { where?: PrismaWhere }) {
      const counts = await Promise.all(
        kinds.map((kind) =>
          tables[kind].table().count({ where: forKind(kind, where) } as never)
        )
      )
      return (counts as number[]).reduce((sum, count) => sum + count, 0)
    },
    /** Counts for each value of one column. */
    async groupBy({
      by: [column = 'id'],
      where = {},
    }: {
      by: string[]
      where?: PrismaWhere
    }) {
      const totals = new Map<unknown, number>()
      for (const kind of kinds) {
        const own = columnOf(kind, column)
        const rows = (await tables[kind].table().groupBy({
          by: [own],
          where: forKind(kind, where),
          _count: { _all: true },
        } as never)) as Array<Row & { _count: { _all: number } }>
        for (const row of rows)
          totals.set(row[own], (totals.get(row[own]) ?? 0) + row._count._all)
      }
      return [...totals].map(([value, count]) => ({
        [column]: value,
        _count: { _all: count },
      }))
    },
  }

  return { model, only, perKind }
}
