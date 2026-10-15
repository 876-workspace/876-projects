import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { createHash } from 'node:crypto'

const url = process.env.PROJECTS_DATABASE_URL
if (!url) throw new Error('PROJECTS_DATABASE_URL is required')
const target = new URL(url)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55439' ||
  target.pathname !== '/runtime_repository_test'
)
  throw new Error(
    'Repository smoke requires the disposable runtime_repository_test database on localhost:55439'
  )
const client = new pg.Client({ connectionString: url })
await client.connect()
await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
const migrations = new URL('../prisma/migrations/', import.meta.url)
for (const name of (await readdir(migrations))
  .filter((name) => /^\d/.test(name))
  .sort())
  await client.query(
    await readFile(new URL(`${name}/migration.sql`, migrations), 'utf8')
  )
const repository = await import('../src/modules/runtime/runtime.repository.js')
const { disconnectDb } = await import('../src/db/index.js')
try {
  await client.query(
    "INSERT INTO projects_tenants (id,organization_id,created_at,updated_at) VALUES ('tenant_test','org_test',1,1)"
  )
  const base = {
    tenantId: 'tenant_test',
    projectId: null,
    externalSessionId: 'native_test',
    harnessKey: 'codex-cli',
    harnessVersion: '0.162.1',
    capabilitiesJson: [],
    health: 'starting',
    lastHeartbeatAt: null,
    lastRecognizedEventAt: null,
    recognizedEventCount: 0,
    recognizedClassCounts: null,
    malformedEventCount: 0,
    startedAt: 1n,
    stoppedAt: null,
    createdAt: 1n,
    updatedAt: 1n,
  }
  await repository.createObserver({
    ...base,
    id: 'observer_a',
    adapterInstanceId: 'adapter_a',
  })
  await repository.createObserverCredential({
    id: 'credential_a',
    tenantId: base.tenantId,
    observerInstanceId: 'observer_a',
    tokenHash: 'hash_a',
    expiresAt: 9999999999n,
    revokedAt: null,
    createdAt: 1n,
  })
  const binding = {
    id: 'binding_a',
    tenantId: base.tenantId,
    projectId: null,
    externalSessionId: base.externalSessionId,
    harnessSessionId: null,
    executionId: null,
    bindingGeneration: 0,
    observerInstanceId: 'observer_a',
    boundAt: 1n,
  }
  const first = await repository.createBinding(binding)
  assert.equal(first?.bindingGeneration, 0)
  await repository.createObserver({
    ...base,
    id: 'observer_b',
    adapterInstanceId: 'adapter_b',
    createdAt: 2n,
  })
  assert.equal(
    (await repository.retrieveObserver(base.tenantId, 'observer_a'))?.health,
    'stopped'
  )
  assert.equal(
    (await repository.findCredentialByHash(base.tenantId, 'hash_a'))?.revokedAt,
    2n
  )
  assert.equal(
    await repository.createBinding({ ...binding, id: 'binding_stale' }),
    null
  )
  const replacement = await repository.createBinding({
    ...binding,
    id: 'binding_b',
    observerInstanceId: 'observer_b',
    boundAt: 2n,
  })
  assert.equal(replacement?.bindingGeneration, 1)
  await repository.createObserver({
    ...base,
    id: 'observer_claude',
    adapterInstanceId: 'adapter_c',
    harnessKey: 'claude-code',
    createdAt: 3n,
  })
  assert.equal(
    (await repository.retrieveObserver(base.tenantId, 'observer_b'))?.stoppedAt,
    null
  )
  await repository.createObserverCredential({
    id: 'credential_b',
    tenantId: base.tenantId,
    observerInstanceId: 'observer_b',
    tokenHash: 'hash_b',
    expiresAt: 9999999999n,
    revokedAt: null,
    createdAt: 3n,
  })
  await repository.createObserverCredential({
    id: 'credential_c',
    tenantId: base.tenantId,
    observerInstanceId: 'observer_b',
    tokenHash: 'hash_c',
    expiresAt: 9999999999n,
    revokedAt: null,
    createdAt: 4n,
  })
  assert.equal(
    (await repository.findCredentialByHash(base.tenantId, 'hash_b'))?.revokedAt,
    4n
  )
  const started = performance.now()
  await Promise.all(
    Array.from({ length: 100 }, (_, index) =>
      repository.recordRecognizedEvent(
        base.tenantId,
        'observer_b',
        'tool.started',
        BigInt(index),
        100n
      )
    )
  )
  const observer = await repository.retrieveObserver(
    base.tenantId,
    'observer_b'
  )
  assert.equal(observer?.recognizedEventCount, 100)
  assert.equal(observer?.lastRecognizedEventAt, 99n)
  assert.deepEqual(observer?.recognizedClassCounts, { 'tool.started': 100 })
  await assert.rejects(
    repository.withRuntimeTransaction(async () => {
      await repository.recordRecognizedEvent(
        base.tenantId,
        'observer_b',
        'tool.started',
        100n,
        100n
      )
      throw new Error('test rollback')
    }),
    { message: 'test rollback' }
  )
  assert.equal(
    (await repository.retrieveObserver(base.tenantId, 'observer_b'))
      ?.recognizedEventCount,
    100
  )
  console.log(
    `100 concurrent counter folds: ${(performance.now() - started).toFixed(1)}ms; no lost increments`
  )
  console.log(
    'Observer replacement, harness isolation, credential rotation and stale-generation denial passed'
  )
  const { ingestRuntimeEvents } =
    await import('../src/modules/runtime/runtime.ingest.service.js')
  const token = 'pjrt_local_test_only'
  await repository.createObserverCredential({
    id: 'credential_benchmark',
    scopes: ['runtime:ingest'],
    tenantId: base.tenantId,
    observerInstanceId: 'observer_b',
    tokenHash: createHash('sha256').update(token).digest('hex'),
    expiresAt: 9999999999n,
    revokedAt: null,
    createdAt: 5n,
  })
  await repository.createBinding({
    ...binding,
    id: 'binding_benchmark',
    observerInstanceId: 'observer_b',
    executionId: 'execution_benchmark',
    projectId: null,
    boundAt: 5n,
  })
  let writes = 0
  let transactions = 0
  let queries = 0
  const originalQuery = pg.Client.prototype.query
  pg.Client.prototype.query = new Proxy(originalQuery, {
    apply(target, thisArg, args) {
      const sql = typeof args[0] === 'string' ? args[0] : args[0]?.text
      if (typeof sql === 'string') {
        queries++
        if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql)) writes++
        if (/^\s*BEGIN\b/i.test(sql)) transactions++
      }
      return Reflect.apply(target, thisArg, args)
    },
  })
  const ingestStarted = performance.now()
  const now = Math.floor(Date.now() / 1000)
  const result = await ingestRuntimeEvents('org_test', token, {
    events: Array.from({ length: 100 }, (_, index) => ({
      sourceEventId: `source_${index}`,
      credentialId: 'credential_benchmark',
      organizationId: 'org_test',
      externalSessionId: 'native_test',
      harnessKey: 'codex-cli',
      source: 'otlp' as const,
      kind: 'tool.started' as const,
      nativeItemId: `native_item_${index}`,
      occurredAt: now,
      safeAttributes: { toolName: 'shell' },
    })),
  })
  pg.Client.prototype.query = originalQuery
  assert.equal(result.error, null)
  assert.equal(result.data?.length, 100)
  console.log(
    `100 bound tool events: ${(performance.now() - ingestStarted).toFixed(1)}ms; ${queries} queries; ${writes} writes; ${transactions} transactions`
  )
  const retries = await Promise.all(
    Array.from({ length: 5 }, () =>
      ingestRuntimeEvents('org_test', token, {
        events: [
          {
            sourceEventId: 'concurrent_retry',
            organizationId: 'org_test',
            externalSessionId: 'native_test',
            harnessKey: 'codex-cli',
            source: 'otlp' as const,
            kind: 'tool.started' as const,
            nativeItemId: 'concurrent_item',
            occurredAt: now,
            safeAttributes: { toolName: 'shell' },
          },
        ],
      })
    )
  )
  assert.equal(
    retries.every((result) => result.error === null),
    true
  )
  assert.equal(
    retries.filter((result) => result.data?.[0]?.duplicate === false).length,
    1
  )
  console.log(
    'Concurrent duplicate batches serialize to exactly one accepted event'
  )
  await repository.revokeObserverCredential(
    base.tenantId,
    'credential_benchmark',
    BigInt(now)
  )
  assert.equal(
    await repository.withRuntimeTransaction(() =>
      repository.lockIngestAuthority(
        base.tenantId,
        'native_test',
        'observer_b',
        'credential_benchmark',
        'binding_benchmark',
        BigInt(now)
      )
    ),
    false
  )
  console.log('Authority revoked after preflight cannot enter an ingest fold')
  await client.query(`INSERT INTO projects_execution_items
    (id, tenant_id, execution_id, external_session_id, binding_generation, kind, title, status, started_at, provenance)
    SELECT 'page_' || lpad(i::text, 4, '0'), 'tenant_test', 'execution_paging', 'native_test', 1,
      'command', 'shell', 'completed', 1000 + i / 3, 'native-log'
    FROM generate_series(0, 1199) AS i`)
  const seen = new Set<string>()
  let cursor: string | undefined
  const readStarted = performance.now()
  for (;;) {
    const rows = await repository.listItemsByExecution(
      base.tenantId,
      'execution_paging',
      { limit: 200, cursor }
    )
    for (const row of rows) {
      assert.equal(
        seen.has(row.id),
        false,
        'cursor must not duplicate equal-timestamp items'
      )
      seen.add(row.id)
    }
    if (rows.length < 200) break
    cursor = repository.itemCursorFor(rows.at(-1)!)
  }
  assert.equal(seen.size, 1200)
  const plan = await client.query(`EXPLAIN (ANALYZE, FORMAT JSON)
    SELECT id FROM projects_execution_items
    WHERE tenant_id = 'tenant_test' AND execution_id = 'execution_paging'
    AND (started_at > 1200 OR (started_at = 1200 AND id > 'page_0600'))
    ORDER BY started_at, id LIMIT 200`)
  const size = await client.query(
    `SELECT pg_total_relation_size('projects_execution_items')::text AS bytes`
  )
  console.log(
    `1200 tied-timestamp items paged without gaps/duplicates: ${(performance.now() - readStarted).toFixed(1)}ms; item relation ${size.rows[0].bytes} bytes`
  )
  console.log(
    `Timeline query plan: ${JSON.stringify(plan.rows[0]['QUERY PLAN'])}`
  )
} finally {
  await disconnectDb()
  await client.end()
}
