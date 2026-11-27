import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  STATE_CHECKS,
  stateCheckName,
  type StateCheck,
} from '../state-checks.js'

/**
 * Every entry in `STATE_CHECKS` has a live CHECK whose value list equals the
 * owning enum, and the live constraint rejects a value outside it.
 *
 * The bad-value insert runs against a one-column copy of the column carrying
 * the live constraint definition (inside a rolled-back transaction), so no
 * other column, key or trigger of the real table can refuse it first.
 */

const BAD_VALUE = 'not-a-state-value'

type LiveCheck = { definition: string; validated: boolean }

async function liveCheck(
  client: PoolClient,
  entry: StateCheck
): Promise<LiveCheck | null> {
  const result = await client.query<{ definition: string; validated: boolean }>(
    `SELECT pg_get_constraintdef(c.oid) AS definition, c.convalidated AS validated
       FROM pg_constraint c
      WHERE c.contype = 'c' AND c.conrelid = $1::regclass AND c.conname = $2`,
    [`"${entry.table}"`, stateCheckName(entry)]
  )
  return result.rows[0] ?? null
}

/** The quoted literals of a CHECK definition, in order. */
function listedValues(definition: string): string[] {
  return [...definition.matchAll(/'((?:[^']|'')*)'::/g)].map((match) =>
    match[1]!.replaceAll("''", "'")
  )
}

async function rejectsBadValue(
  client: PoolClient,
  entry: StateCheck,
  definition: string
): Promise<boolean> {
  const probe = `state_check_probe`
  const column = `"${entry.column}"`
  await client.query('BEGIN')
  try {
    await client.query(
      `CREATE TEMP TABLE ${probe} ON COMMIT DROP AS SELECT ${column} FROM "${entry.table}" WITH NO DATA`
    )
    await client.query(`ALTER TABLE ${probe} ADD ${definition}`)
    await client.query(`INSERT INTO ${probe} (${column}) VALUES ($1)`, [
      entry.values[0],
    ])
    await client.query('SAVEPOINT bad')
    let rejected = false
    try {
      await client.query(`INSERT INTO ${probe} (${column}) VALUES ($1)`, [
        BAD_VALUE,
      ])
    } catch (error) {
      rejected = (error as { code?: string }).code === '23514'
      await client.query('ROLLBACK TO SAVEPOINT bad')
    }
    return rejected
  } finally {
    await client.query('ROLLBACK')
  }
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'State columns are limited to their owning enum',
  () => {
    let pool: Pool
    let client: PoolClient

    beforeAll(async () => {
      pool = new Pool({ connectionString: process.env.PROJECTS_DATABASE_URL })
      client = await pool.connect()
    })
    afterAll(async () => {
      client.release()
      await pool.end()
    })

    it('names each column once', () => {
      const keys = STATE_CHECKS.map((entry) => `${entry.table}.${entry.column}`)
      expect(new Set(keys).size).toBe(keys.length)
    })

    it.each(STATE_CHECKS.map((entry) => [entry.field, entry] as const))(
      '%s',
      async (_field, entry) => {
        const live = await liveCheck(client, entry)
        expect(live, `${stateCheckName(entry)} is missing`).not.toBeNull()
        expect(live!.validated).toBe(true)
        expect(listedValues(live!.definition).sort()).toEqual(
          [...entry.values].sort()
        )
        expect(live!.definition.includes('IS NULL')).toBe(entry.nullable)
        // A known value is accepted (the insert throws otherwise); the bad one is refused.
        expect(await rejectsBadValue(client, entry, live!.definition)).toBe(true)
      }
    )
  }
)
