import { mkdtemp, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  collectErrorRegistry,
  collectOpenApi,
  collectStatistics,
  readCollectorEntry,
  redactContract,
  collectDocsSnapshot,
} from './docs-collectors.js'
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
})
