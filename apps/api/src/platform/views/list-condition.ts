import type { PrismaWhere, ViewFieldBuilder } from './compile.js'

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
