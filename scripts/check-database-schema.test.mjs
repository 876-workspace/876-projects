import assert from 'node:assert/strict'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  analyzeSchema,
  baselineKeys,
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
  @@unique([tenantId, id])
}
${child}`
  const reversed = passing.replace(
    '@@unique([tenantId, id])',
    '@@unique([id, tenantId])'
  )
  assert.ok(violationKeys(failing).includes('tenant-unique:Parent'))
  assert.deepEqual(violationKeys(passing), [])
  // The tenant column must lead: [id, tenantId] does not serve a tenant-first lookup.
  assert.ok(violationKeys(reversed).includes('tenant-unique:Parent'))
})

test('tenant-nullable: an optional tenant column fails, a required one passes', () => {
  const failing = `
model Owned {
  id       String  @id
  tenantId String? @map("tenant_id")
}
`
  const passing = failing.replace('String?', 'String ')
  assert.deepEqual(violationKeys(failing), ['tenant-nullable:Owned.tenantId'])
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

test('state-check: type, scope, intent, observed, risk, category and confidence columns are state columns', () => {
  const names = [
    'type',
    'scope',
    'intent',
    'observed',
    'risk',
    'category',
    'confidence',
    'ownerType',
    'subjectScope',
  ]
  const schema = `
model Thing {
  id String @id
${names.map((name) => `  ${name} String`).join('\n')}
}
`
  assert.deepEqual(
    violationKeys(schema),
    names.map((name) => `state-check:Thing.${name}`).sort()
  )
})

test('state-check: a CHECK must limit the column to a value list', () => {
  const schema = `
model Job {
  id     String @id
  status String
  @@map("projects_jobs")
}
`
  const mentionsOnly = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c" CHECK ("status" <> '');
ALTER TABLE "projects_jobs" ADD CONSTRAINT "d" CHECK (length("status") > 0);
`
  const anyArray = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK (("status")::text = ANY (ARRAY['queued'::text, 'done'::text]));
`
  const orChain = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK ("status" = 'queued' OR "status" = 'done');
`
  const nullableIn = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK ("status" IS NULL OR "status" IN ('queued', 'done'));
`
  const exhaustiveBranchOr = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK (("status" = 'queued' AND "x" IS NULL) OR ("status" = 'done' AND "x" IS NOT NULL));
`

  // False-pass patterns that MUST NOT satisfy state-check:
  const conditionalOr = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK ("status" = 'done' OR "completed_at" IS NULL);
`
  const guardOr = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK (source_type <> 'org_group' OR status = 'member');
`
  const negatedEq = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK (NOT ("status" = 'bad'));
`
  const caseWhen = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK (CASE WHEN "status" = 'x' THEN true ELSE true END);
`
  const nonLiteralAny = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK (NOT ("status" = ANY("other_ids")));
`
  const notIn = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c"
  CHECK ("status" NOT IN ('agreed', 'rejected') OR "answered_by" IS NOT NULL);
`
  const blockCommented = `
/* ALTER TABLE "projects_jobs" ADD CONSTRAINT "c" CHECK ("status" IN ('queued')); */
/* outer /* CHECK ("status" IN ('queued')) */ still comment */
`

  assert.deepEqual(violationKeys(schema, mentionsOnly), [
    'state-check:Job.status',
  ])
  assert.deepEqual(violationKeys(schema, anyArray), [])
  assert.deepEqual(violationKeys(schema, orChain), [])
  assert.deepEqual(violationKeys(schema, nullableIn), [])
  assert.deepEqual(violationKeys(schema, exhaustiveBranchOr), [])
  for (const invalid of [
    conditionalOr,
    guardOr,
    negatedEq,
    caseWhen,
    nonLiteralAny,
    notIn,
    blockCommented,
  ]) {
    assert.deepEqual(
      violationKeys(schema, invalid),
      ['state-check:Job.status'],
      invalid
    )
  }
  assert.equal(checkedColumns(notIn).has('projects_jobs\0NOT'), false)
  assert.equal(checkedColumns(notIn).has('projects_jobs\0not'), false)
})

test('state-check: unnamed checks do not overwrite each other; renames, shorthand drops, strings and unquoted case work', () => {
  const multiSchema = `
model Transition {
  id         String @id
  fromStatus String @map("from_status")
  toStatus   String @map("to_status")
  count      Int
  @@map("projects_transitions")
}
`
  const multiUnnamed = `
CREATE TABLE "projects_transitions" (
  "id" TEXT NOT NULL,
  "from_status" TEXT NOT NULL,
  "to_status" TEXT NOT NULL,
  "count" INTEGER NOT NULL,
  CHECK ("from_status" IN ('draft', 'done') AND "to_status" IN ('draft', 'done')),
  CHECK ("count" >= 0)
);
`
  assert.deepEqual(violationKeys(multiSchema, multiUnnamed), [])

  const jobSchema = `
model Job {
  id     String @id
  status String
  @@map("projects_jobs")
}
`
  const renamedTableAndColumn = `
CREATE TABLE OLD_JOBS (
  id TEXT NOT NULL,
  OLD_STATUS TEXT NOT NULL CHECK (OLD_STATUS IN ('a--b', 'c;d'))
);
ALTER TABLE OLD_JOBS RENAME TO projects_jobs;
ALTER TABLE projects_jobs RENAME COLUMN OLD_STATUS TO STATUS;
`
  assert.deepEqual(violationKeys(jobSchema, renamedTableAndColumn), [])

  const droppedWithoutColumnKeyword = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c1" CHECK ("status" IN ('a', 'b'));
ALTER TABLE "projects_jobs" DROP "status";
`
  assert.deepEqual(violationKeys(jobSchema, droppedWithoutColumnKeyword), [
    'state-check:Job.status',
  ])

  const renamedThenDroppedConstraint = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "c1" CHECK ("status" IN ('a', 'b'));
ALTER TABLE "projects_jobs" RENAME CONSTRAINT "c1" TO "c2";
ALTER TABLE "projects_jobs" DROP CONSTRAINT "c2";
`
  assert.deepEqual(violationKeys(jobSchema, renamedThenDroppedConstraint), [
    'state-check:Job.status',
  ])
})

test('documented exemptions: @schema-check-ignore requires a reason and open media types are exempt', () => {
  const withReason = `
model Artifact {
  id String @id
  // @schema-check-ignore tenant-nullable: Global rows intentionally use NULL tenant_id
  tenantId String? @map("tenant_id")
  mimeType String  @map("mime_type")
  contentType String @map("content_type")
  // @schema-check-ignore state-check: Free-form external vendor category
  category String
}
`
  assert.deepEqual(violationKeys(withReason), [])

  const withoutReason = `
model Artifact {
  id String @id
  // @schema-check-ignore state-check:
  status String
}
`
  assert.deepEqual(violationKeys(withoutReason), [
    'state-check:Artifact.status',
  ])
})

test('state-check: a later migration that drops the CHECK, its column or its table removes it', () => {
  const schema = `
model Job {
  id     String @id
  status String
  @@map("projects_jobs")
}
`
  const add = `
ALTER TABLE "projects_jobs" ADD CONSTRAINT "projects_jobs_status_check"
  CHECK ("status" IN ('queued','done'));
`
  const inline = `
CREATE TABLE "projects_jobs" (
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL CHECK ("status" IN ('queued','done'))
);
`
  const failing = ['status']
  const dropped = `${add}ALTER TABLE "projects_jobs" DROP CONSTRAINT "projects_jobs_status_check";`
  const droppedIfExists = `${add}ALTER TABLE "projects_jobs" DROP CONSTRAINT IF EXISTS "projects_jobs_status_check", ADD COLUMN "x" TEXT;`
  const droppedInline = `${inline}ALTER TABLE "projects_jobs" DROP CONSTRAINT "projects_jobs_status_check";`
  const droppedColumn = `${add}ALTER TABLE "projects_jobs" DROP COLUMN "status";`
  const droppedTable = `${add}DROP TABLE "projects_jobs";`
  const replaced = `${dropped}
ALTER TABLE "projects_jobs" ADD CONSTRAINT "projects_jobs_status_check2"
  CHECK ("status" IN ('a'));`
  const replacedInOneStatement = `${add}ALTER TABLE "projects_jobs" DROP CONSTRAINT "projects_jobs_status_check",
  ADD CONSTRAINT "projects_jobs_status_check2" CHECK ("status" IN ('a'));`
  for (const sql of [
    dropped,
    droppedIfExists,
    droppedInline,
    droppedColumn,
    droppedTable,
  ])
    assert.deepEqual(
      violationKeys(schema, sql).map((key) => key.split('.')[1]),
      failing,
      sql
    )
  assert.deepEqual(violationKeys(schema, replaced), [])
  assert.deepEqual(violationKeys(schema, replacedInOneStatement), [])
  assert.deepEqual(violationKeys(schema, add), [])
  assert.deepEqual(violationKeys(schema, inline), [])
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
  assert.equal(run(args, quiet, {}), 0)

  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n  v Float\n}\n'
  )
  assert.equal(run(args, quiet, {}), 1)
  // An update never baselines a violation it did not already know.
  assert.equal(run([...args, '--update-baseline'], quiet, {}), 1)
  assert.equal(run(args, quiet, {}), 1)
  assert.equal(
    run([...args, '--update-baseline', '--accept-new'], quiet, {}),
    0
  )
  assert.equal(run(args, quiet, {}), 0)

  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n}\n'
  )
  assert.equal(run(args, quiet, {}), 1)
})

test('an update that did not read the extension schemas keeps their baseline entries', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), '876-database-schema-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const schemaDir = path.join(directory, 'schema')
  const migrationsDir = path.join(directory, 'migrations')
  mkdirSync(schemaDir)
  mkdirSync(migrationsDir)
  const baselineFile = path.join(directory, 'baseline.json')
  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n}\n'
  )
  const known = {
    schema: {},
    extensions: { float: ['float:Customer.balance'] },
  }
  writeFileSync(baselineFile, JSON.stringify(known))
  const quiet = { log() {}, error() {} }
  assert.equal(
    run(
      [
        '--schema-dir',
        schemaDir,
        '--migrations-dir',
        migrationsDir,
        '--baseline',
        baselineFile,
        '--update-baseline',
      ],
      quiet,
      {}
    ),
    0
  )
  assert.deepEqual(
    [...baselineKeys(JSON.parse(readFileSync(baselineFile, 'utf8')))],
    ['extensions:float:Customer.balance']
  )
})

test('a missing or empty extension directory or an empty schema directory fails instead of passing', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), '876-database-schema-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const schemaDir = path.join(directory, 'schema')
  const migrationsDir = path.join(directory, 'migrations')
  const emptyExtDir = path.join(directory, 'ext-empty')
  mkdirSync(schemaDir)
  mkdirSync(migrationsDir)
  mkdirSync(emptyExtDir)
  const baselineFile = path.join(directory, 'baseline.json')
  const messages = []
  const quiet = {
    log() {},
    error(message) {
      messages.push(message)
    },
  }
  const args = [
    '--schema-dir',
    schemaDir,
    '--migrations-dir',
    migrationsDir,
    '--baseline',
    baselineFile,
  ]
  assert.equal(run(args, quiet, {}), 1, 'no models')
  writeFileSync(
    path.join(schemaDir, 'a.prisma'),
    'model A {\n  id String @id\n}\n'
  )
  assert.equal(run(args, quiet, {}), 0)
  assert.equal(
    run(
      [...args, '--extensions-dir', path.join(directory, 'missing')],
      quiet,
      {}
    ),
    1,
    'missing extension directory'
  )
  assert.equal(
    run(
      [...args, '--extensions-dir', emptyExtDir, '--require-extensions'],
      quiet,
      {}
    ),
    1,
    'empty extension directory with --require-extensions'
  )
  assert.ok(
    messages.some((message) =>
      message.includes(`No Prisma models found in ${emptyExtDir}`)
    )
  )
  assert.equal(run([...args, '--require-extensions'], quiet, {}), 1)
  assert.ok(
    messages.some((message) =>
      message.includes('Extension schemas are required')
    )
  )
  // Env-based extension requirement fails when extensions dir is absent, while isolated env passes.
  assert.equal(
    run(args, quiet, { PROJECTS_SCHEMA_EXTENSIONS_REQUIRED: '1' }),
    1
  )
})

test('the repository schema passes against its committed baseline even when outer extension env vars are set', () => {
  assert.equal(run([], { log() {}, error() {} }, {}), 0)
})
