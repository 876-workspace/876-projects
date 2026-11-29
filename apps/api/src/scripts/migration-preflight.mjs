import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import pg from 'pg'

const identityMigration = '20261013060000_project_identity'
const originalChecksum =
  'f5ef93374489d08c1960e52b2ebcf86ba5a2c6bf2912ef2daab2a5c893d2e531'
const sanitizedChecksum =
  '2534dda3ffd905bdfa547feb098ee6fbca0c639d068c05ba75d0920d3557f8f5'

export function verifyMigrationLedger(candidate, applied) {
  if (candidate.get(identityMigration) !== sanitizedChecksum) {
    throw new Error(`Unexpected candidate checksum for ${identityMigration}`)
  }

  const remaining = new Map(candidate)
  const exceptions = []
  for (const { name, checksum, complete } of applied) {
    const expected = remaining.get(name)
    if (expected === undefined) {
      throw new Error(`Unexpected or duplicate migration in ledger: ${name}`)
    }
    if (!complete) {
      throw new Error(`Unfinished or rolled-back migration in ledger: ${name}`)
    }
    if (checksum !== expected) {
      if (name !== identityMigration || checksum !== originalChecksum) {
        throw new Error(`Unexpected ledger checksum for ${name}`)
      }
      exceptions.push(name)
    }
    remaining.delete(name)
  }

  if (remaining.size > 0) {
    throw new Error(`Migrations missing from ledger: ${[...remaining.keys()].join(', ')}`)
  }
  return exceptions
}

async function preflight() {
  const databaseUrl = process.env.PROJECTS_DIRECT_DATABASE_URL
  if (!databaseUrl) throw new Error('Set PROJECTS_DIRECT_DATABASE_URL')

  const root = new URL('../../prisma/migrations/', import.meta.url)
  const candidate = new Map()
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const sql = await readFile(new URL(`${entry.name}/migration.sql`, root))
    candidate.set(entry.name, createHash('sha256').update(sql).digest('hex'))
  }

  const schema = pg.escapeIdentifier(new URL(databaseUrl).searchParams.get('schema') ?? 'public')
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    await client.query('BEGIN READ ONLY')
    const { rows } = await client.query(`
      SELECT migration_name AS name, checksum,
             finished_at IS NOT NULL AND rolled_back_at IS NULL AS complete
      FROM ${schema}."_prisma_migrations"
      ORDER BY migration_name
    `)
    const exceptions = verifyMigrationLedger(candidate, rows)
    await client.query('COMMIT')
    for (const name of exceptions) console.log(`Approved historical checksum: ${name}`)
    console.log(`Migration preflight passed for ${rows.length} ledger rows`)
  } finally {
    await client.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await preflight()
}
