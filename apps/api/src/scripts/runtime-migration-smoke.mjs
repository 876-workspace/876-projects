import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

const databaseUrl = process.env.PROJECTS_MIGRATION_TEST_DATABASE_URL
if (!databaseUrl)
  throw new Error(
    'Set PROJECTS_MIGRATION_TEST_DATABASE_URL to an isolated local database'
  )
const target = new URL(databaseUrl)
if (
  !['127.0.0.1', 'localhost'].includes(target.hostname) ||
  !target.pathname.includes('test')
)
  throw new Error('Migration smoke requires a local disposable test database')
const base =
  process.env.PROJECTS_MIGRATION_BASE ??
  '714672e0ec51095e7c20e2c8f53954189945031d'
const prefixes = ['apps/api/prisma/migrations/', 'prisma/migrations/']
const root = new URL('../../prisma/migrations/', import.meta.url)
const current = (await readdir(root)).filter((name) => /^\d/.test(name)).sort()
const baseline = execFileSync(
  'git',
  ['ls-tree', '-r', '--name-only', base, ...prefixes],
  { encoding: 'utf8' }
)
  .trim()
  .split('\n')
  .filter((path) => path.endsWith('/migration.sql'))
const client = new pg.Client({ connectionString: databaseUrl })
await client.connect()
const schema = `runtime_smoke_${Date.now()}`
try {
  await client.query(`CREATE SCHEMA "${schema}"`)
  await client.query(`SET search_path TO "${schema}"`)
  for (const name of current)
    await client.query(
      await readFile(new URL(`${name}/migration.sql`, root), 'utf8')
    )
  console.log('Empty database migration chain passed')
  await client.query(`DROP SCHEMA "${schema}" CASCADE`)
  await client.query(`CREATE SCHEMA "${schema}"`)
  await client.query(`SET search_path TO "${schema}"`)
  for (const path of baseline)
    await client.query(
      execFileSync('git', ['show', `${base}:${path}`], { encoding: 'utf8' })
    )
  const applied = new Set(baseline.map((path) => path.split('/').at(-2)))
  for (const name of current)
    if (!applied.has(name))
      await client.query(
        await readFile(new URL(`${name}/migration.sql`, root), 'utf8')
      )
  console.log(`Upgrade from ${base} passed`)
  await client.query(
    "INSERT INTO projects_tenants (id, organization_id, created_at, updated_at) VALUES ('tenant_smoke','org_smoke',1,1)"
  )
  await client.query(
    "INSERT INTO projects_runtime_observer_instances (id, tenant_id, external_session_id, harness_key, adapter_instance_id, started_at, created_at, updated_at) VALUES ('obs_smoke','tenant_smoke','native_smoke','codex-cli','adapter_smoke',1,1,1)"
  )
  await client.query(
    "INSERT INTO projects_runtime_events (id,tenant_id,source_event_id,external_session_id,binding_generation,observer_instance_id,kind,occurred_at,received_at,source,credential_id,session_binding_id,transport_auth_version) VALUES ('evt_smoke','tenant_smoke','src_smoke','native_smoke',0,'obs_smoke','tool.started',1,1,'otlp','cred_retained','bind_retained',1)"
  )
  await assert.rejects(
    client.query(
      "DELETE FROM projects_runtime_observer_instances WHERE id='obs_smoke'"
    ),
    { code: '23001' }
  )
  const events = await client.query(
    "SELECT id FROM projects_runtime_events WHERE id='evt_smoke'"
  )
  assert.equal(events.rowCount, 1)
  console.log('Observer deletion preserves retained flight recorder passed')
} finally {
  await client.query('SET search_path TO public')
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
  await client.end()
}
