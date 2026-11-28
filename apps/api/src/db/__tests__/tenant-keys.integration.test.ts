import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * Generated from the database catalog: every foreign key that carries the
 * tenant column on both sides, (tenant_id, parent_id) -> (tenant_id, id), must
 * reject a child row that points at another tenant's parent.
 *
 * Each case runs in a rolled-back transaction. Constraints that are not under
 * test (CHECKs, other foreign keys, triggers, NOT NULL on non-key columns) are
 * dropped on the two tables inside that transaction, so the only constraint
 * that can refuse the insert is the foreign key itself: the expected error is
 * SQLSTATE 23503 naming that constraint. A same-tenant control insert proves
 * the row is otherwise valid.
 */

const tenantA = 'tenant_keys_a'
const tenantB = 'tenant_keys_b'
const schemaDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../prisma/schema'
)

interface TenantKey {
  name: string
  child: string
  parent: string
  columns: string[]
  references: string[]
}

interface Column {
  name: string
  type: string
  category: string
  typeName: string
  notNull: boolean
  generated: boolean
  inKey: boolean
}

const TENANT_KEYS_SQL = `
  SELECT c.conname AS name,
         c.conrelid::regclass::text AS child,
         c.confrelid::regclass::text AS parent,
         ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, o)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n
               ORDER BY k.o) AS columns,
         ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, o)
               JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n
               ORDER BY k.o) AS "references"
  FROM pg_constraint c
  WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
  ORDER BY c.conrelid::regclass::text, c.conname`

function quote(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`
}

function sampleValue(column: Column, salt: string): string | null {
  switch (column.category) {
    case 'S':
      return `${salt}_${column.name}`
    case 'N':
      return salt === 'parent' ? '1' : '2'
    case 'B':
      return 'false'
    case 'D':
      return '2026-01-01T00:00:00Z'
    case 'A':
      return '{}'
    default:
      return ['json', 'jsonb'].includes(column.typeName) ? '{}' : null
  }
}

async function columnsOf(client: PoolClient, table: string): Promise<Column[]> {
  const result = await client.query(
    `SELECT a.attname::text AS name,
            format_type(a.atttypid, a.atttypmod) AS type,
            t.typcategory AS category,
            t.typname AS "typeName",
            a.attnotnull AS "notNull",
            (a.attgenerated <> '' OR a.attidentity <> '') AS generated,
            EXISTS (
              SELECT 1 FROM pg_constraint k
              WHERE k.conrelid = a.attrelid AND k.contype IN ('p', 'u')
                AND a.attnum = ANY (k.conkey)
            ) OR EXISTS (
              SELECT 1 FROM pg_index i
              WHERE i.indrelid = a.attrelid AND i.indisunique
                AND a.attnum = ANY (i.indkey::int2[])
            ) AS "inKey"
     FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
     WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY a.attnum`,
    [table]
  )
  return result.rows as Column[]
}

/** Leaves only the unique keys and the foreign key under test enforced. */
async function relax(
  client: PoolClient,
  table: string,
  keep: string | null,
  columns: Column[]
) {
  const constraints = await client.query(
    `SELECT conname, contype FROM pg_constraint
     WHERE conrelid = $1::regclass AND contype IN ('c', 'f', 'x')`,
    [table]
  )
  for (const row of constraints.rows as { conname: string }[]) {
    if (row.conname === keep) continue
    await client.query(
      `ALTER TABLE ${table} DROP CONSTRAINT ${quote(row.conname)}`
    )
  }
  await client.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`)
  for (const column of columns) {
    if (column.notNull && !column.inKey && !column.generated)
      await client.query(
        `ALTER TABLE ${table} ALTER COLUMN ${quote(column.name)} DROP NOT NULL`
      )
  }
}

async function insertRow(
  client: PoolClient,
  table: string,
  columns: Column[],
  fixed: Map<string, string>,
  salt: string
) {
  const names: string[] = []
  const placeholders: string[] = []
  const values: string[] = []
  for (const column of columns) {
    if (column.generated) continue
    const value = fixed.has(column.name)
      ? fixed.get(column.name)!
      : column.inKey
        ? sampleValue(column, salt)
        : null
    if (value === null) continue
    names.push(quote(column.name))
    values.push(value)
    placeholders.push(`$${values.length}::${column.type}`)
  }
  await client.query(
    `INSERT INTO ${table} (${names.join(', ')}) VALUES (${placeholders.join(', ')})`,
    values
  )
}

/** Schema relations whose key carries `tenantId` on both sides next to the parent id. */
function declaredTenantRelations(): number {
  let count = 0
  for (const file of readdirSync(schemaDir).filter((f) => f.endsWith('.prisma'))) {
    for (const line of readFileSync(path.join(schemaDir, file), 'utf8').split('\n')) {
      const fields = line.match(/fields:\s*\[([^\]]*)\]/)?.[1]
      const references = line.match(/references:\s*\[([^\]]*)\]/)?.[1]
      if (!fields || !references || !line.includes('@relation(')) continue
      const own = fields.split(',').map((x) => x.trim())
      const target = references.split(',').map((x) => x.trim())
      if (own.length > 1 && own.includes('tenantId') && target.includes('tenantId'))
        count += 1
    }
  }
  return count
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Tenant-keyed foreign keys reject cross-tenant links',
  () => {
    let pool: Pool
    let keys: TenantKey[] = []

    beforeAll(async () => {
      pool = new Pool({ connectionString: process.env.PROJECTS_DATABASE_URL })
      const result = await pool.query(TENANT_KEYS_SQL)
      keys = (result.rows as TenantKey[]).filter(
        (key) =>
          key.columns.includes('tenant_id') &&
          key.references.includes('tenant_id') &&
          key.columns.length > 1
      )
    })
    afterAll(async () => {
      await pool.end()
    })

    it('has a tenant-keyed foreign key for every composite relation in the Prisma schema', () => {
      expect(keys.length).toBeGreaterThanOrEqual(declaredTenantRelations())
    })

    it('rejects a child row that names another tenant parent, for every tenant-keyed key', async () => {
      expect(keys.length).toBeGreaterThan(0)
      const failures: string[] = []
      for (const key of keys) {
        const client = await pool.connect()
        try {
          await client.query('BEGIN')
          const childColumns = await columnsOf(client, key.child)
          const parentColumns =
            key.parent === key.child
              ? childColumns
              : await columnsOf(client, key.parent)
          await relax(client, key.child, key.name, childColumns)
          if (key.parent !== key.child)
            await relax(client, key.parent, null, parentColumns)

          const refValues = new Map<string, string>()
          const parentByName = new Map(parentColumns.map((c) => [c.name, c]))
          key.references.forEach((name) => {
            refValues.set(
              name,
              name === 'tenant_id'
                ? tenantB
                : (sampleValue(parentByName.get(name)!, 'ref') ?? 'ref')
            )
          })
          await insertRow(client, key.parent, parentColumns, refValues, 'parent')

          const link = (tenant: string) => {
            const fixed = new Map<string, string>()
            key.columns.forEach((column, index) => {
              const referenced = key.references[index]!
              fixed.set(
                column,
                referenced === 'tenant_id' ? tenant : refValues.get(referenced)!
              )
            })
            return fixed
          }

          await client.query('SAVEPOINT cross_tenant')
          let rejected: { code?: string; constraint?: string } | null = null
          try {
            await insertRow(client, key.child, childColumns, link(tenantA), 'child')
          } catch (error) {
            rejected = error as { code?: string; constraint?: string }
          }
          if (!rejected) failures.push(`${key.name}: cross-tenant insert was accepted`)
          else if (rejected.code !== '23503' || rejected.constraint !== key.name)
            failures.push(
              `${key.name}: rejected by ${rejected.code} ${rejected.constraint}, expected 23503 ${key.name}`
            )
          await client.query('ROLLBACK TO SAVEPOINT cross_tenant')

          try {
            await insertRow(client, key.child, childColumns, link(tenantB), 'child')
          } catch (error) {
            const reason = (error as { message?: string }).message
            failures.push(`${key.name}: same-tenant control insert failed: ${reason}`)
          }
        } finally {
          await client.query('ROLLBACK').catch(() => undefined)
          client.release()
        }
      }
      expect(failures).toEqual([])
    }, 120_000)
  }
)
