import { createHash } from 'node:crypto'
import { Prisma } from './generated/prisma/client.js'

type Queryable = Pick<Prisma.TransactionClient, '$queryRaw'>
type SectionQueries<Sections> = { [Name in keyof Sections]: Prisma.Sql }
type SectionRows<Sections> = { [Name in keyof Sections]: Sections[Name][] }

/** The rows of every query as one JSON document. */
const sectionsDocument = (queries: SectionQueries<Record<string, unknown>>) =>
  Prisma.sql`json_build_object(${Prisma.join(
    Object.entries(queries).map(
      ([name, query]) =>
        Prisma.sql`${name}::text, (SELECT coalesce(json_agg(section), '[]'::json) FROM (${query}) section)`
    )
  )})::text`

/**
 * Runs several row queries in one statement and returns their rows by name.
 * `common` holds shared CTEs, starting with WITH. Each query keeps its own
 * ORDER BY. Values arrive as JSON, so a BIGINT is a number: see `bigints`.
 */
export async function readSections<Sections extends Record<string, unknown>>(
  db: Queryable,
  queries: SectionQueries<Sections>,
  common: Prisma.Sql = Prisma.empty
): Promise<SectionRows<Sections>> {
  return JSON.parse(
    await readDocument(db, queries, common)
  ) as SectionRows<Sections>
}

// Text, so that the driver and Prisma never parse the document themselves.
async function readDocument(
  db: Queryable,
  queries: SectionQueries<Record<string, unknown>>,
  common: Prisma.Sql
): Promise<string> {
  const [row] = await db.$queryRaw<{ sections: string }[]>(
    Prisma.sql`${common} SELECT ${sectionsDocument(queries)} AS sections`
  )
  return row!.sections
}

/** How `readSections` is called, so that a reader can take its place. */
export type SectionReader = typeof readSections

/**
 * Two readers that agree on one digest of what a set of queries returns.
 * `whole` returns the rows. `unread` returns none: the database digests them
 * and sends the digest alone, which tells whether they are still the same for
 * a fraction of the cost of reading them.
 */
export function digestedSections() {
  const digests: string[] = []
  const whole: SectionReader = async <Sections extends Record<string, unknown>>(
    db: Queryable,
    queries: SectionQueries<Sections>,
    common: Prisma.Sql = Prisma.empty
  ) => {
    const document = await readDocument(db, queries, common)
    digests.push(createHash('md5').update(document).digest('hex'))
    return JSON.parse(document) as SectionRows<Sections>
  }
  const unread: SectionReader = async <
    Sections extends Record<string, unknown>,
  >(
    db: Queryable,
    queries: SectionQueries<Sections>,
    common: Prisma.Sql = Prisma.empty
  ) => {
    const [row] = await db.$queryRaw<{ digest: string }[]>(
      Prisma.sql`${common} SELECT md5(${sectionsDocument(queries)}) AS digest`
    )
    digests.push(row!.digest)
    return Object.fromEntries(
      Object.keys(queries).map((name) => [name, []])
    ) as unknown as SectionRows<Sections>
  }
  return { whole, unread, digests }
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
