import { mkdtemp, readdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  collectErrorRegistry,
  collectMcpTools,
  collectOpenApi,
  collectSchema,
  collectStatistics,
  readCollectorEntry,
  redactContract,
  collectDocsSnapshot,
} from './docs-collectors.js'
import { exportToolRegistry } from './scripts/export-tool-registry.js'
import { readFileSync } from 'node:fs'
import billingFixture from './__fixtures__/docs/billing-reference.json'

describe('bounded authoritative collectors', () => {
  const statistics = {
    metrics: [
      {
        key: 'invoices-issued',
        owner: 'billing',
        category: 'sales',
        unit: 'count',
        dataScope: 'organization, platform',
        definition: 'Invoices issued in the period.',
        source: 'src/metrics/sales.ts#invoicesIssued',
        module: 'invoices',
      },
      {
        key: 'payments-recorded',
        owner: 'billing',
        category: 'payments',
        unit: 'count',
        dataScope: 'organization, platform',
        definition: 'Payments recorded in the period.',
        source: 'src/metrics/payments.ts',
      },
    ],
    reports: [
      {
        key: 'organization-activity',
        owner: 'billing',
        category: 'sales',
        dataScope: 'platform',
        definition: 'Invoice activity by organization.',
        source: 'src/reports/activity.ts',
        columns: [
          {
            name: 'organization',
            type: 'string',
            description: 'Organization ID.',
          },
        ],
        filters: [],
      },
    ],
  }
  it('collects two metrics and one report and rejects a missing owner', () => {
    expect(collectStatistics(JSON.stringify(statistics))).toEqual(statistics)
    const { owner: _owner, ...missingOwner } = statistics.metrics[0]!
    void _owner
    expect(() =>
      collectStatistics(
        JSON.stringify({ ...statistics, metrics: [missingOwner] })
      )
    ).toThrow()
    expect(() => collectStatistics('{not json}')).toThrow()
  })
  it('registers the statistics collector and fingerprints its validated snapshot', async () => {
    const root = await mkdtemp(join(tmpdir(), 'docs-statistics-'))
    try {
      await writeFile(join(root, 'statistics.json'), JSON.stringify(statistics))
      const input = {
        key: 'statistics' as const,
        directory: root,
        path: 'statistics.json',
        sourceId: 'source',
        revision: null,
      }
      const first = await collectDocsSnapshot(input)
      const second = await collectDocsSnapshot(input)
      expect(first.collectorKey).toBe('statistics')
      expect(first.payload).toEqual(statistics)
      expect(second.fingerprint).toBe(first.fingerprint)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  it('collects representative shared Billing registry enum statuses without executing its source', () => {
    const registry = readFileSync(
      new URL('./__fixtures__/docs/billing-errors.fixture.ts', import.meta.url),
      'utf8'
    )
    expect(collectErrorRegistry(registry, 'Billing').errors).toEqual(
      billingFixture.errors
    )
    expect(billingFixture.originalErrorCount).toBe(171)
  })
  it('preserves real Billing security, path parameters, request schemas and error refs', () => {
    const collected = collectOpenApi(JSON.stringify(billingFixture.openapi))
    expect(billingFixture.originalOperationCount).toBe(624)
    expect(collected.operations).toHaveLength(2)
    expect(
      collected.operations.find((operation) => operation.method === 'POST')
        ?.requestBody
    ).toMatchObject({ required: true })
    expect(
      collected.operations.find((operation) => operation.method === 'GET')
        ?.parameters
    ).toContainEqual(expect.objectContaining({ name: 'roleId', in: 'path' }))
    expect(collected.document).toEqual(billingFixture.openapi)
  })
  it('extracts static 876 errors without evaluating code', () => {
    expect(
      collectErrorRegistry(
        `const errors = {'billing/late-fee-not-applicable': {message: 'Late fee is not applicable.', httpStatus: 409 as const, retryable: false}, 'billing/dynamic': makeSecret()}`,
        'billing'
      )
    ).toEqual({
      errors: [
        {
          code: 'billing/late-fee-not-applicable',
          domain: 'billing',
          message: 'Late fee is not applicable.',
          status: 409,
          retryable: false,
          owner: 'billing',
          state: 'active',
        },
      ],
    })
    expect(() =>
      collectErrorRegistry('throw new Error("never execute")', null)
    ).toThrow('No static')
    expect(
      collectErrorRegistry(
        'export const PROJECTS_ERRORS = {} as const',
        'projects'
      )
    ).toEqual({ errors: [] })
  })

  it('collects operations and canonical schemas with inherited security and parameters', () => {
    const document = {
      openapi: '3.1.0',
      info: { title: 'Billing API' },
      security: [{ bearer: ['invoices:write'] }],
      paths: {
        '/invoices/{id}/late-fee': {
          parameters: [{ name: 'id', in: 'path', required: true }],
          post: {
            operationId: 'assessLateFee',
            responses: {
              '409': {
                description: 'Not applicable',
                'x-error-codes': ['billing/late-fee-not-applicable'],
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Invoice: {
            type: 'object',
            properties: {
              password: { type: 'string', example: 'secret-value' },
            },
          },
        },
      },
    }
    const result = collectOpenApi(JSON.stringify(document))
    expect(result.operations[0]).toMatchObject({
      operationId: 'assessLateFee',
      method: 'POST',
      path: '/invoices/{id}/late-fee',
      security: document.security,
      parameters: [{ name: 'id', in: 'path', required: true }],
    })
    expect(JSON.stringify(result.document)).not.toContain('secret-value')
    expect(result.document?.components).toMatchObject({
      schemas: { Invoice: { type: 'object' } },
    })
  })

  it('does not infer an API from invalid input and rejects unsafe YAML aliases', () => {
    expect(() => collectOpenApi('{"paths":{}}')).toThrow(
      'authoritative OpenAPI'
    )
    expect(() =>
      collectOpenApi('openapi: 3.1.0\npaths: *missing', true)
    ).toThrow()
  })

  it('redacts credentials before upload', () => {
    const result = redactContract({
      servers: [{ url: 'https://user:password@example.com/api?token=secret' }],
      example: { token: 'private-token', password: 'private-password' },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /private-token|private-password|user:password|token=secret/
    )
  })

  it('refuses environment files, traversal, oversized files and symlinks', async () => {
    const root = await mkdtemp(join(tmpdir(), 'docs-collector-'))
    try {
      await writeFile(join(root, '.env'), 'TOKEN=private')
      await writeFile(join(root, 'large.json'), 'x'.repeat(1048577))
      await writeFile(join(root, 'openapi.json'), '{}')
      await symlink(join(root, 'openapi.json'), join(root, 'link.json'))
      await expect(readCollectorEntry(root, '.env')).rejects.toThrow(
        'Environment'
      )
      await expect(
        readCollectorEntry(root, '../outside.json')
      ).rejects.toThrow()
      await expect(readCollectorEntry(root, 'large.json')).rejects.toThrow(
        'under 1 MB'
      )
      await expect(readCollectorEntry(root, 'link.json')).rejects.toThrow()
      await expect(
        readCollectorEntry(root, join(root, 'openapi.json'))
      ).rejects.toThrow()
      expect(await readCollectorEntry(root, 'openapi.json')).toBe('{}')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('redacts private keys, bearer/JWT values and secret schema defaults before upload', () => {
    const sample = {
      headers: { Authorization: 'Bearer test_value_that_is_not_a_real_secret' },
      privateKey: '-----BEGIN PRIVATE KEY-----fixture-----END PRIVATE KEY-----',
      jwtExample: 'eyJmaXh0dXJl.eyJmaXh0dXJl.signature',
      properties: {
        password: { type: 'string', default: 'sensitive-default' },
        apiToken: { type: 'string', example: 'sensitive-token' },
      },
      server:
        'https://user:pass@example.test/api?api_key=sensitive-query&version=1',
    }
    const redacted = JSON.stringify(redactContract(sample))
    expect(redacted).not.toMatch(
      /sensitive-default|sensitive-token|sensitive-query|user:pass|BEGIN PRIVATE|eyJmaXh0dXJl/
    )
    expect(redacted).toContain('version=1')
  })
  it('bounds the normalized snapshot separately from the collector input size', async () => {
    const root = await mkdtemp(join(tmpdir(), 'docs-large-snapshot-'))
    try {
      await writeFile(
        join(root, 'openapi.json'),
        JSON.stringify({
          openapi: '3.1.0',
          info: { title: 'Large', version: '1' },
          paths: {},
          components: { description: 'x'.repeat(3 * 1024 * 1024) },
        })
      )
      await expect(
        collectDocsSnapshot({
          key: 'openapi',
          directory: root,
          path: 'openapi.json',
          sourceId: 'source',
          revision: null,
        })
      ).rejects.toThrow('snapshot exceeds')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  it('rejects composed registries instead of interpreting unresolved imports as removed errors', () => {
    expect(() =>
      collectErrorRegistry(
        'export const ERRORS = { ...BILLING_ERRORS }',
        'Billing'
      )
    ).toThrow('Composed registries')
  })

  it('collects the SDK reference from package source with the compiler API', async () => {
    const snapshot = await collectDocsSnapshot({
      key: 'typedoc',
      directory: fileURLToPath(
        new URL('./discovery/__fixtures__/repo', import.meta.url)
      ),
      path: 'packages/sdk/package.json',
      sourceId: 'source_1',
      revision: 'abc123',
    })
    expect(snapshot.collectorKey).toBe('typedoc')
    expect(snapshot.collectorVersion).toBe('2')
    if (snapshot.collectorKey !== 'typedoc') throw new Error('typedoc')
    expect(snapshot.payload.package).toEqual({
      name: '@acme/sdk',
      version: '1.2.0',
    })
    const issues = snapshot.payload.resources.find((r) => r.name === 'issues')
    expect(issues?.methods.map((m) => m.name)).toEqual([
      'issues.list',
      'issues.retrieve',
      'issues.close',
    ])
    expect(issues?.methods[2]?.parameters).toEqual([
      expect.objectContaining({ name: 'issueId', required: true }),
      expect.objectContaining({
        name: 'reason',
        required: false,
        default: "'done'",
      }),
    ])
    expect(issues?.object.map((attribute) => attribute.name)).toEqual([
      'id',
      'title',
      'status',
      'project',
    ])
    await expect(
      collectDocsSnapshot({
        key: 'typedoc',
        directory: fileURLToPath(
          new URL('./discovery/__fixtures__/repo', import.meta.url)
        ),
        path: 'packages/utils',
        sourceId: 'source_1',
        revision: null,
      })
    ).rejects.toThrow('no client resource with methods')
  })

  const prismaSoftwareFixture = `
// Trimmed from apps/api/prisma/schema/software.prisma
datasource db {
  provider = "postgresql"
}

generator client {
  provider = "prisma-client-js"
}

enum SoftwareEntityStatus {
  active
  archived
}

model SoftwareEntity {
  id                   String   @id
  tenantId             String   @map("tenant_id")
  projectId            String   @map("project_id")
  key                  String
  name                 String
  aliases              String[] @default([])
  kind                 String
  profile              String   @default("generic")
  summary              String?
  lifecycle            String   @default("active")
  docDepth             String   @default("stub") @map("doc_depth")
  reviewState          String   @default("accepted") @map("review_state")
  origin               String   @default("manual")
  evidenceSource       String   @default("human") @map("evidence_source")
  confidence           String   @default("medium")
  verificationState    String   @default("inferred") @map("verification_state")
  parentEntityId       String?  @map("parent_entity_id")
  docPageId            String?  @map("doc_page_id")
  attributes           Json?
  clientVisible        Boolean  @default(false) @map("client_visible")
  revision             Int      @default(1)
  createdByUserId      String?  @map("created_by_user_id")
  createdByExecutionId String?  @map("created_by_execution_id")
  archivedAt           BigInt?  @map("archived_at")
  createdAt            BigInt   @map("created_at")
  updatedAt            BigInt   @map("updated_at")

  tenant            Tenant                   @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  project           Project                  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  parent            SoftwareEntity?          @relation("SoftwareEntityTree", fields: [parentEntityId], references: [id], onDelete: SetNull)
  children          SoftwareEntity[]         @relation("SoftwareEntityTree")
  outgoingRelations SoftwareEntityRelation[] @relation("SoftwareRelationFrom")
  incomingRelations SoftwareEntityRelation[] @relation("SoftwareRelationTo")
  links             SoftwareEntityLink[]

  @@unique([tenantId, projectId, key])
  @@index([tenantId, projectId, kind])
  @@index([tenantId, projectId, parentEntityId])
  @@index([tenantId, projectId, reviewState])
  @@map("projects_software_entities")
}

model SoftwareEntityRelation {
  id           String  @id
  tenantId     String  @map("tenant_id")
  fromEntityId String  @map("from_entity_id")
  toEntityId   String  @map("to_entity_id")
  type         String
  note         String?
  createdAt    BigInt  @map("created_at")

  tenant     Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  fromEntity SoftwareEntity @relation("SoftwareRelationFrom", fields: [fromEntityId], references: [id], onDelete: Cascade)
  toEntity   SoftwareEntity @relation("SoftwareRelationTo", fields: [toEntityId], references: [id], onDelete: Cascade)

  @@unique([fromEntityId, toEntityId, type])
  @@index([tenantId, toEntityId])
  @@map("projects_software_entity_relations")
}

model SoftwareEntityLink {
  id                   String  @id
  tenantId             String  @map("tenant_id")
  entityId             String  @map("entity_id")
  subjectType          String  @map("subject_type")
  subjectId            String  @map("subject_id")
  relation             String
  docsStatus           String? @map("docs_status")
  docsReason           String? @map("docs_reason")
  createdByUserId      String? @map("created_by_user_id")
  createdByExecutionId String? @map("created_by_execution_id")
  createdAt            BigInt  @map("created_at")

  tenant Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  entity SoftwareEntity @relation(fields: [entityId], references: [id], onDelete: Cascade)

  @@unique([entityId, subjectType, subjectId, relation])
  @@index([tenantId, subjectType, subjectId])
  @@map("projects_software_entity_links")
}
`

  it('collects Prisma models, fields, relations, indexes and table names while skipping non-model blocks', () => {
    const result = collectSchema(prismaSoftwareFixture)
    expect(result.dialect).toBe('prisma')
    expect(result.models.map((m) => m.name)).toEqual([
      'SoftwareEntity',
      'SoftwareEntityRelation',
      'SoftwareEntityLink',
    ])

    const entity = result.models[0]!
    expect(entity.table).toBe('projects_software_entities')
    expect(entity.indexes).toContainEqual({
      kind: 'unique',
      fields: ['tenantId', 'projectId', 'key'],
    })
    expect(entity.indexes).toContainEqual({
      kind: 'id',
      fields: ['id'],
    })
    expect(entity.indexes).toContainEqual({
      kind: 'index',
      fields: ['tenantId', 'projectId', 'kind'],
    })

    const parentEntityIdField = entity.fields.find(
      (f) => f.name === 'parentEntityId'
    )
    expect(parentEntityIdField).toEqual({
      name: 'parentEntityId',
      type: 'String',
      nullable: true,
      list: false,
      default: null,
      attributes: ['@map("parent_entity_id")'],
    })

    const aliasesField = entity.fields.find((f) => f.name === 'aliases')
    expect(aliasesField).toEqual({
      name: 'aliases',
      type: 'String',
      nullable: false,
      list: true,
      default: '[]',
      attributes: ['@default([])'],
    })
    const lifecycleField = entity.fields.find((f) => f.name === 'lifecycle')
    expect(lifecycleField?.default).toBe('active')

    expect(entity.relations).toContainEqual({
      field: 'project',
      target: 'Project',
      onDelete: 'Cascade',
    })
    expect(entity.relations).toContainEqual({
      field: 'parent',
      target: 'SoftwareEntity',
      onDelete: 'SetNull',
    })
    expect(entity.relations).toContainEqual({
      field: 'links',
      target: 'SoftwareEntityLink',
      onDelete: null,
    })
  })

  it('collects real repository Prisma schema files end to end through collectDocsSnapshot', async () => {
    const repoRoot = join(import.meta.dirname, '../..')
    const snap1 = await collectDocsSnapshot({
      key: 'schema',
      directory: repoRoot,
      path: 'apps/api/prisma/schema/software.prisma',
      sourceId: 'source',
      revision: null,
    })
    const snap2 = await collectDocsSnapshot({
      key: 'schema',
      directory: repoRoot,
      path: 'apps/api/prisma/schema/software.prisma',
      sourceId: 'source',
      revision: null,
    })
    expect(snap1.collectorKey).toBe('schema')
    expect(snap2.fingerprint).toBe(snap1.fingerprint)
    if (snap1.collectorKey !== 'schema') throw new Error('expected schema')
    expect(snap1.payload.models.map((m) => m.name)).toEqual([
      'SoftwareEntity',
      'SoftwareEntityRelation',
      'SoftwareEntityLink',
      'SoftwareBinding',
      'SoftwareBindingLink',
      'RepositoryChange',
      'RepositoryChangedPath',
    ])
    const softwareEntity = snap1.payload.models.find(
      (m) => m.name === 'SoftwareEntity'
    )!
    expect(softwareEntity.table).toBe('projects_software_entities')
    expect(softwareEntity.indexes).toContainEqual({
      kind: 'unique',
      fields: ['tenantId', 'projectId', 'key'],
    })
    expect(
      softwareEntity.fields.find((f) => f.name === 'parentEntityId')?.nullable
    ).toBe(true)
    expect(softwareEntity.relations).toContainEqual({
      field: 'project',
      target: 'Project',
      onDelete: 'Cascade',
    })

    const docsSnap = await collectDocsSnapshot({
      key: 'schema',
      directory: repoRoot,
      path: 'apps/api/prisma/schema/docs.prisma',
      sourceId: 'source',
      revision: null,
    })
    if (docsSnap.collectorKey !== 'schema') throw new Error('expected schema')
    expect(docsSnap.payload.models.map((m) => m.name)).toContain('DocsPage')

    const schemaDir = join(repoRoot, 'apps/api/prisma/schema')
    const prismaFiles = (await readdir(schemaDir)).filter((f) =>
      f.endsWith('.prisma')
    )
    expect(prismaFiles.length).toBeGreaterThan(20)
    let totalModels = 0
    for (const file of prismaFiles) {
      const parsed = collectSchema(readFileSync(join(schemaDir, file), 'utf8'))
      expect(parsed.dialect).toBe('prisma')
      totalModels += parsed.models.length
    }
    expect(totalModels).toBeGreaterThan(50)
  })

  it('exports the six gateway tools once, sorted by name, with JSON Schema inputs and collects cleanly', async () => {
    const exported = (await exportToolRegistry()).snapshot
    const names = exported.tools.map((tool) => tool.name)
    expect(names).toEqual([
      'projects_context',
      'projects_describe',
      'projects_read',
      'projects_session',
      'projects_workflow',
      'projects_write',
    ])
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))

    for (const tool of exported.tools) {
      expect(typeof tool.description).toBe('string')
      expect(tool.description?.length).toBeGreaterThan(0)
      expect(tool.inputSchema).toMatchObject({ type: 'object' })
    }

    const root = await mkdtemp(join(tmpdir(), 'docs-mcp-tools-'))
    try {
      await writeFile(
        join(root, 'tools.json'),
        `${JSON.stringify(exported, null, 2)}\n`
      )
      const snap1 = await collectDocsSnapshot({
        key: 'mcp-tools',
        directory: root,
        path: 'tools.json',
        sourceId: 'source',
        revision: null,
      })
      const snap2 = await collectDocsSnapshot({
        key: 'mcp-tools',
        directory: root,
        path: 'tools.json',
        sourceId: 'source',
        revision: null,
      })
      expect(snap1.collectorKey).toBe('mcp-tools')
      expect(snap2.fingerprint).toBe(snap1.fingerprint)
      if (snap1.collectorKey !== 'mcp-tools')
        throw new Error('expected mcp-tools')
      expect(snap1.payload.tools.map((tool) => tool.name)).toEqual(names)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rejects a file that fails mcpRegistrySnapshotSchema and names the first invalid path', async () => {
    expect(() =>
      collectMcpTools(
        JSON.stringify({
          tools: [
            { name: 'valid_tool', description: 'Valid.' },
            { name: '', description: 'Invalid empty name.' },
          ],
        })
      )
    ).toThrow(/tools\.1\.name/)

    const root = await mkdtemp(join(tmpdir(), 'docs-mcp-tools-invalid-'))
    try {
      await writeFile(
        join(root, 'invalid-tools.json'),
        JSON.stringify({
          tools: [{ description: 'Missing name' }],
        })
      )
      await expect(
        collectDocsSnapshot({
          key: 'mcp-tools',
          directory: root,
          path: 'invalid-tools.json',
          sourceId: 'source',
          revision: null,
        })
      ).rejects.toThrow(/tools\.0\.name/)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
