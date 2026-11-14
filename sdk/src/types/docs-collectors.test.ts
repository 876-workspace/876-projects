import { describe, expect, it } from 'vitest'
import {
  docsCollectorSnapshotSchema,
  schemaSnapshotSchema,
  statisticsSnapshotSchema,
  typedocSnapshotSchema,
} from './docs-collectors.js'

const metric = {
  key: 'invoices-issued',
  owner: 'billing',
  category: 'sales',
  unit: 'count',
  dataScope: 'organization, platform',
  definition: 'Invoices issued in the period.',
  source: 'src/metrics/sales.ts#invoicesIssued',
  module: 'invoices',
}
const report = {
  key: 'organization-activity',
  owner: 'billing',
  category: 'sales',
  dataScope: 'platform',
  definition: 'Invoice activity by organization.',
  source: 'src/reports/activity.ts',
  columns: [
    { name: 'organization', type: 'string', description: 'Organization ID.' },
  ],
  filters: [
    { name: 'period', type: 'string', description: 'Reporting period.' },
  ],
}

describe('statistics snapshot contract', () => {
  it('accepts metrics, reports and their optional product module', () => {
    const payload = { metrics: [metric], reports: [report] }
    expect(statisticsSnapshotSchema.parse(payload)).toEqual(payload)
    expect(
      docsCollectorSnapshotSchema.parse({
        collectorKey: 'statistics',
        collectorVersion: '1',
        sourceId: 'source',
        sourcePath: 'statistics.json',
        trust: 'client-observed',
        observedRevision: null,
        fingerprint: 'fingerprint',
        collectedAt: 1,
        payload,
      }).payload
    ).toEqual(payload)
  })
  it.each([
    'key',
    'owner',
    'category',
    'unit',
    'dataScope',
    'definition',
    'source',
  ])('requires metric %s', (field) => {
    const missing = { ...metric } as Record<string, unknown>
    delete missing[field]
    expect(
      statisticsSnapshotSchema.safeParse({ metrics: [missing], reports: [] })
        .success
    ).toBe(false)
  })
  it.each([
    'key',
    'owner',
    'category',
    'dataScope',
    'definition',
    'source',
    'columns',
    'filters',
  ])('requires report %s', (field) => {
    const missing = { ...report } as Record<string, unknown>
    delete missing[field]
    expect(
      statisticsSnapshotSchema.safeParse({ metrics: [], reports: [missing] })
        .success
    ).toBe(false)
  })
  it('enforces collection and report bounds at the limits', () => {
    const atLimit = {
      metrics: Array.from({ length: 1000 }, () => metric),
      reports: Array.from({ length: 500 }, () => report),
    }
    expect(statisticsSnapshotSchema.safeParse(atLimit).success).toBe(true)
    expect(
      statisticsSnapshotSchema.safeParse({
        ...atLimit,
        metrics: [...atLimit.metrics, metric],
      }).success
    ).toBe(false)
    expect(
      statisticsSnapshotSchema.safeParse({
        ...atLimit,
        reports: [...atLimit.reports, report],
      }).success
    ).toBe(false)
    const columns = Array.from({ length: 100 }, () => report.columns[0])
    const filters = Array.from({ length: 50 }, () => report.filters[0])
    expect(
      statisticsSnapshotSchema.safeParse({
        metrics: [],
        reports: [{ ...report, columns, filters }],
      }).success
    ).toBe(true)
    expect(
      statisticsSnapshotSchema.safeParse({
        metrics: [],
        reports: [{ ...report, columns: [...columns, report.columns[0]] }],
      }).success
    ).toBe(false)
    expect(
      statisticsSnapshotSchema.safeParse({
        metrics: [],
        reports: [{ ...report, filters: [...filters, report.filters[0]] }],
      }).success
    ).toBe(false)
  })
})

const typedocAttr = {
  name: 'id',
  type: 'string',
  required: true,
  nullable: false,
  description: 'Release identifier.',
}
const typedocParam = {
  name: 'input.version',
  type: 'string',
  required: true,
  default: null,
  description: 'Semantic version tag.',
}
const typedocMethod = {
  name: 'releases.create',
  signature:
    'releases.create(organizationId: string, projectId: string, input: CreateReleaseInput): Promise<Result<Release>>',
  parameters: [typedocParam],
  returns: {
    type: 'Promise<Result<Release>>',
    description: 'The created release.',
  },
  source: 'sdk/src/resources/releases.ts',
}
const typedocResource = {
  name: 'releases',
  importPath: '@876/projects',
  object: [typedocAttr],
  methods: [typedocMethod],
}

describe('typedoc snapshot contract', () => {
  it('accepts package metadata, resources, object attributes and methods', () => {
    const payload = {
      package: { name: '@876/projects', version: '0.4.2' },
      resources: [typedocResource],
    }
    expect(typedocSnapshotSchema.parse(payload)).toEqual(payload)
    expect(
      docsCollectorSnapshotSchema.parse({
        collectorKey: 'typedoc',
        collectorVersion: '1',
        sourceId: 'source',
        sourcePath: 'sdk/typedoc.json',
        trust: 'client-observed',
        observedRevision: null,
        fingerprint: 'fingerprint',
        collectedAt: 1,
        payload,
      }).payload
    ).toEqual(payload)
  })

  it('rejects snapshots over resource, method, attribute and parameter bounds', () => {
    const atResourceLimit = {
      package: { name: '@876/projects', version: null },
      resources: Array.from({ length: 200 }, (_, i) => ({
        ...typedocResource,
        name: `res${i}`,
      })),
    }
    expect(typedocSnapshotSchema.safeParse(atResourceLimit).success).toBe(true)
    expect(
      typedocSnapshotSchema.safeParse({
        ...atResourceLimit,
        resources: [...atResourceLimit.resources, typedocResource],
      }).success
    ).toBe(false)

    const methods100 = Array.from({ length: 100 }, (_, i) => ({
      ...typedocMethod,
      name: `releases.m${i}`,
    }))
    const attrs200 = Array.from({ length: 200 }, (_, i) => ({
      ...typedocAttr,
      name: `attr${i}`,
    }))
    const params100 = Array.from({ length: 100 }, (_, i) => ({
      ...typedocParam,
      name: `param${i}`,
    }))
    expect(
      typedocSnapshotSchema.safeParse({
        package: { name: '@876/projects', version: '1.0.0' },
        resources: [
          {
            ...typedocResource,
            object: attrs200,
            methods: [{ ...typedocMethod, parameters: params100 }, ...methods100.slice(1)],
          },
        ],
      }).success
    ).toBe(true)

    expect(
      typedocSnapshotSchema.safeParse({
        package: { name: '@876/projects', version: '1.0.0' },
        resources: [
          {
            ...typedocResource,
            methods: [...methods100, typedocMethod],
          },
        ],
      }).success
    ).toBe(false)

    expect(
      typedocSnapshotSchema.safeParse({
        package: { name: '@876/projects', version: '1.0.0' },
        resources: [
          {
            ...typedocResource,
            object: [...attrs200, typedocAttr],
          },
        ],
      }).success
    ).toBe(false)

    expect(
      typedocSnapshotSchema.safeParse({
        package: { name: '@876/projects', version: '1.0.0' },
        resources: [
          {
            ...typedocResource,
            methods: [
              {
                ...typedocMethod,
                parameters: [...params100, typedocParam],
              },
            ],
          },
        ],
      }).success
    ).toBe(false)
  })
})

const schemaFieldSample = {
  name: 'parentEntityId',
  type: 'String',
  nullable: true,
  list: false,
  default: null,
  attributes: ['@db.VarChar(36)'],
}
const schemaModelSample = {
  name: 'SoftwareEntity',
  table: 'projects_software_entities',
  fields: [schemaFieldSample],
  relations: [
    { field: 'project', target: 'Project', onDelete: 'Cascade' },
  ],
  indexes: [
    { kind: 'unique' as const, fields: ['tenantId', 'projectId', 'key'] },
  ],
}

describe('schema snapshot contract', () => {
  it('accepts prisma models, fields, relations and indexes', () => {
    const payload = {
      dialect: 'prisma' as const,
      models: [schemaModelSample],
    }
    expect(schemaSnapshotSchema.parse(payload)).toEqual(payload)
    expect(
      docsCollectorSnapshotSchema.parse({
        collectorKey: 'schema',
        collectorVersion: '1',
        sourceId: 'source',
        sourcePath: 'apps/api/prisma/schema/software.prisma',
        trust: 'client-observed',
        observedRevision: null,
        fingerprint: 'fingerprint',
        collectedAt: 1,
        payload,
      }).payload
    ).toEqual(payload)
  })

  it('enforces 500-model and 300-field bounds', () => {
    const models500 = Array.from({ length: 500 }, (_, i) => ({
      ...schemaModelSample,
      name: `Model${i}`,
    }))
    expect(
      schemaSnapshotSchema.safeParse({ dialect: 'prisma', models: models500 })
        .success
    ).toBe(true)
    expect(
      schemaSnapshotSchema.safeParse({
        dialect: 'prisma',
        models: [...models500, schemaModelSample],
      }).success
    ).toBe(false)

    const fields300 = Array.from({ length: 300 }, (_, i) => ({
      ...schemaFieldSample,
      name: `f${i}`,
    }))
    expect(
      schemaSnapshotSchema.safeParse({
        dialect: 'prisma',
        models: [{ ...schemaModelSample, fields: fields300 }],
      }).success
    ).toBe(true)
    expect(
      schemaSnapshotSchema.safeParse({
        dialect: 'prisma',
        models: [
          {
            ...schemaModelSample,
            fields: [...fields300, schemaFieldSample],
          },
        ],
      }).success
    ).toBe(false)
  })
})
