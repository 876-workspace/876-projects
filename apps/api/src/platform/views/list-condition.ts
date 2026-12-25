import {
  literalText,
  type PrismaWhere,
  type ViewFieldBuilder,
  type ViewFieldPathMapping,
} from './compile.js'

/** Wraps a column match in whatever relation holds the column. */
export type WrapMatch = (match: Record<string, unknown>) => PrismaWhere

export const ownColumn: WrapMatch = (match) => match

/** An `in` or `notIn` over a column, directly or through a relation. */
export function listCondition(
  wrap: WrapMatch,
  column: string,
  nullable: boolean
): ViewFieldBuilder {
  return ({ operator, value }) => {
    if (operator === 'is-empty' || (operator === 'has-none' && !value))
      return wrap({ [column]: null })
    if (operator === 'is-not-empty' || (operator === 'has-any' && !value))
      return wrap({ [column]: { not: null } })
    const values = value as string[]
    if (operator === 'has-any' || operator === 'is-any-of')
      return wrap({ [column]: { in: values } })
    const excluded = wrap({ [column]: { notIn: values } })
    return nullable ? { OR: [wrap({ [column]: null }), excluded] } : excluded
  }
}

/** A date stored as whole seconds, as every date in this database is. */
export const dateColumn = (
  path: string,
  nullable = false
): ViewFieldPathMapping => ({
  path,
  type: 'date',
  dateStorage: 'unix-seconds',
  nullable,
})

/** "Archived is yes" or "Archived is no", for rows with an `archivedAt`. */
export const archivedCondition: ViewFieldBuilder = ({ value }) => ({
  archivedAt: value === false ? null : { not: null },
})

/** Chosen values of a field no column holds, each with its own condition. */
export function derivedCondition(
  conditions: Readonly<Record<string, PrismaWhere>>
): ViewFieldBuilder {
  return ({ operator, value }) => {
    if (operator === 'is-empty') return { id: { in: [] } }
    if (operator === 'is-not-empty') return {}
    const chosen = (value as string[]).flatMap((item) =>
      Object.hasOwn(conditions, item) ? [conditions[item]!] : []
    )
    return operator === 'is-none-of' ? { NOT: { OR: chosen } } : { OR: chosen }
  }
}

/** A column holds this text, whatever its case. */
export const holdsText = (q: string) => ({
  contains: literalText(q),
  mode: 'insensitive' as const,
})

/** Text search over some columns of the row itself. */
export const searchColumns = (
  q: string | undefined,
  ...columns: string[]
): PrismaWhere =>
  q
    ? {
        OR: columns.map((column) => ({
          [column]: holdsText(q),
        })),
      }
    : {}

/** How many rows match each value of a derived field, for a grouped view. */
export const derivedCounts =
  (
    conditions: Readonly<Record<string, PrismaWhere>>,
    count: (where: PrismaWhere) => Promise<number>
  ) =>
  (where: PrismaWhere) =>
    Promise.all(
      Object.entries(conditions).map(async ([value, condition]) => ({
        value,
        count: await count({ AND: [where, condition] }),
      }))
    )
