import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  analyzeSchema,
  buildBaseline,
  checkedColumns,
  compareToBaseline,
  parseModels,
  run,
} from './check-database-schema.mjs'

const tenant = `
model Tenant {
  id String @id
}
`

function violationKeys(schema, sql = '') {
  return analyzeSchema(parseModels(`${tenant}\n${schema}`), sql).map(
    (violation) => violation.key
  )
}

test('tenant-column: a child of a tenant-owned model needs the tenant column', () => {
  const parent = `
model Parent {
  id       String @id
  tenantId String @map("tenant_id")
  @@unique([tenantId, id])
}
`
  const failing = `${parent}
model Child {
  id       String @id
  parentId String @map("parent_id")
  parent   Parent @relation(fields: [parentId], references: [id])
  @@index([parentId])
}
`
  const passing = `${parent}
model Child {
  id       String @id
  tenantId String @map("tenant_id")
  parentId String @map("parent_id")
  parent   Parent @relation(fields: [tenantId, parentId], references: [tenantId, id])
  @@index([tenantId, parentId])
}
`
  assert.ok(violationKeys(failing).includes('tenant-column:Child'))
  assert.deepEqual(violationKeys(passing), [])
})

test('tenant-unique: a referenced tenant model declares @@unique([tenantId, id])', () => {
  const child = `
model Child {
  id       String @id
  tenantId String
  parentId String
  parent   Parent @relation(fields: [tenantId, parentId], references: [tenantId, id])
  @@index([tenantId, parentId])
}
`
  const failing = `
model Parent {
  id       String @id
  tenantId String
}
${child}`
  const passing = `
model Parent {
  id       String @id
  tenantId String
  @@unique([id, tenantId])
}
${child}`
  assert.ok(violationKeys(failing).includes('tenant-unique:Parent'))
  assert.deepEqual(violationKeys(passing), [])
})

test('cross-tenant-fk: a single-column link between tenant models fails', () => {
  const parent = `
model Parent {
  id       String @id
  tenantId String
  @@unique([tenantId, id])
}
`
  const failing = `${parent}
model Child {
  id       String @id
  tenantId String
  parentId String
  parent   Parent @relation(fields: [parentId], references: [id])
  @@index([parentId])
}
`
  const passing = `${parent}
model Child {
  id       String @id
  tenantId String
  parentId String
  parent   Parent @relation(fields: [tenantId, parentId], references: [tenantId, id])
  @@index([tenantId, parentId])
}
`
  assert.ok(violationKeys(failing).includes('cross-tenant-fk:Child.parent'))
  assert.deepEqual(violationKeys(passing), [])
})

test('cross-tenant-fk: a link to the tenant root itself is allowed', () => {
  const schema = `
model Owned {
  id       String @id
  tenantId String
  tenant   Tenant @relation(fields: [tenantId], references: [id])
  @@index([tenantId])
}
`
  assert.deepEqual(violationKeys(schema), [])
})

test('fk-index: foreign-key columns must lead an index', () => {
  const failing = `
model Parent {
  id String @id
}
model Child {
  id       String @id
  parentId String
  parent   Parent @relation(fields: [parentId], references: [id])
}
`
  const passingIndex = failing.replace(
    'parent   Parent @relation(fields: [parentId], references: [id])',
    'parent   Parent @relation(fields: [parentId], references: [id])\n  @@index([parentId, id])'
  )
  const passingUnique = failing.replace(
    'parentId String',
    'parentId String @unique'
  )
  assert.deepEqual(violationKeys(failing), ['fk-index:Child.parent'])
  assert.deepEqual(violationKeys(passingIndex), [])
  assert.deepEqual(violationKeys(passingUnique), [])
  const trailing = failing.replace(
    'parent   Parent @relation(fields: [parentId], references: [id])',
    'parent   Parent @relation(fields: [parentId], references: [id])\n  @@index([id, parentId])'
  )
  assert.deepEqual(violationKeys(trailing), ['fk-index:Child.parent'])
})

test('timestamptz: DateTime needs @db.Timestamptz', () => {
  const failing = `
model Event {
  id        String   @id
  createdAt DateTime @default(now())
}
`
  const passing = failing.replace(
    'DateTime @default',
    'DateTime @db.Timestamptz(3) @default'
  )
  assert.deepEqual(violationKeys(failing), ['timestamptz:Event.createdAt'])
  assert.deepEqual(violationKeys(passing), [])
})

test('float: Float fields fail, Decimal and BigInt pass', () => {
  const failing = `
model Reading {
  id    String @id
  value Float
}
`
  const passing = `
model Reading {
  id    String  @id
  value Decimal @db.Decimal(12, 4)
  cents BigInt
}
`
  assert.deepEqual(violationKeys(failing), ['float:Reading.value'])
  assert.deepEqual(violationKeys(passing), [])
})

test('integer-at: an Int timestamp fails, a BigInt one passes', () => {
  const failing = `
model Event {
  id         String @id
  createdAt  Int    @map("created_at")
  retryCount Int
}
`
  const passing = failing.replace('createdAt  Int ', 'createdAt  BigInt')
  assert.deepEqual(violationKeys(failing), ['integer-at:Event.createdAt'])
  assert.deepEqual(violationKeys(passing), [])
})

test('state-check: a state column needs a CHECK naming it in the migrations', () => {
  const schema = `
model Job {
  id     String @id
  status String @default("queued")
  @@map("projects_jobs")
}
`
  const alter = `
ALTER TABLE "projects_jobs"
  ADD CONSTRAINT "projects_jobs_status_check"
  CHECK ("status" IN ('queued','done'));
`
  const create = `
CREATE TABLE "projects_jobs" (
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('queued','done'))
);
`
  const otherColumn = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c" CHECK ("id" <> '');
`
  const otherTable = `
ALTER TABLE "projects_other" ADD CONSTRAINT "c" CHECK ("status" IN ('a'));
`
  assert.deepEqual(violationKeys(schema), ['state-check:Job.status'])
  assert.deepEqual(violationKeys(schema, otherColumn), [
    'state-check:Job.status',
  ])
  assert.deepEqual(violationKeys(schema, otherTable), [
    'state-check:Job.status',
  ])
  assert.deepEqual(violationKeys(schema, alter), [])
  assert.deepEqual(violationKeys(schema, create), [])
  assert.ok(checkedColumns(alter).has('projects_jobs\0status'))
})

test('the baseline allows known violations, fails new ones and stale entries', () => {
  const violations = analyzeSchema(
    parseModels('model Reading {\n  id String @id\n  value Float\n}'),
    ''
  )
  const baseline = buildBaseline(violations)
  assert.deepEqual(baseline.schema, { float: ['float:Reading.value'] })

  assert.deepEqual(compareToBaseline(violations, baseline, false), {
    fresh: [],
    stale: [],
  })
  assert.equal(
    compareToBaseline(violations, { schema: {} }, false).fresh.length,
    1
  )
  assert.deepEqual(compareToBaseline([], baseline, false).stale, [
    'float:Reading.value',
  ])
})

test('the command exits non-zero for a new violation and zero for a clean schema', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), '876-database-schema-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const schemaDir = path.join(directory, 'schema')
  const migrationsDir = path.join(directory, 'migrations')
  mkdirSync(schemaDir)
  mkdirSync(migrationsDir)
  const baselineFile = path.join(directory, 'baseline.json')
  const quiet = { log() {}, error() {} }
  const args = [
    '--schema-dir',
    schemaDir,
    '--migrations-dir',
    migrationsDir,
    '--baseline',
    baselineFile,
  ]

  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n}\n'
  )
  assert.equal(run(args, quiet), 0)

  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n  v Float\n}\n'
  )
  assert.equal(run(args, quiet), 1)
  assert.equal(run([...args, '--update-baseline'], quiet), 0)
  assert.equal(run(args, quiet), 0)

  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n}\n'
  )
  assert.equal(run(args, quiet), 1)
})

test('the repository schema passes against its committed baseline', () => {
  assert.equal(run([], { log() {}, error() {} }), 0)
})
