import { Prisma } from './generated/prisma/client.js'

type Queryable = Pick<Prisma.TransactionClient, '$queryRaw'>

/**
 * Runs several row queries in one statement and returns their rows by name.
 * `common` holds shared CTEs, starting with WITH. Each query keeps its own
 * ORDER BY. Values arrive as JSON, so a BIGINT is a number: see `bigints`.
 */
export async function readSections<Sections extends Record<string, unknown>>(
  db: Queryable,
  queries: { [Name in keyof Sections]: Prisma.Sql },
  common: Prisma.Sql = Prisma.empty
): Promise<{ [Name in keyof Sections]: Sections[Name][] }> {
  const parts = Object.entries(queries).map(
    ([name, query]) =>
      Prisma.sql`${name}::text, (SELECT coalesce(json_agg(section), '[]'::json) FROM (${query as Prisma.Sql}) section)`
  )
  // Text, so that the driver and Prisma never parse the document themselves.
  const [row] = await db.$queryRaw<{ sections: string }[]>(
    Prisma.sql`${common} SELECT json_build_object(${Prisma.join(parts)})::text AS sections`
  )
  return JSON.parse(row!.sections) as {
    [Name in keyof Sections]: Sections[Name][]
  }
}

type WithBigints<Row, Key extends keyof Row> = Omit<Row, Key> & {
  [Name in Key]: Row[Name] extends number ? bigint : bigint | null
}

/** The row with the named JSON numbers turned back into the BIGINTs they were. */
export function bigints<Row extends object, Key extends keyof Row>(
  row: Row,
  keys: readonly Key[]
): WithBigints<Row, Key> {
  const result = { ...row } as Record<Key, unknown>
  for (const key of keys) {
    const value = row[key]
    result[key] = value == null ? null : BigInt(value as number)
  }
  return result as WithBigints<Row, Key>
}
