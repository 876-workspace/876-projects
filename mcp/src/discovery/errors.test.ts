import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { redactContract } from '../docs-collectors.js'
import {
  classErrors,
  discoverErrors,
  openApiErrors,
  registryErrors,
  safeErrorDetails,
} from './errors.js'
import { runDiscovery } from './index.js'

const repo = fileURLToPath(new URL('./__fixtures__/repo', import.meta.url))

describe('error discovery', () => {
  it('turns a registry into codes with status, retryability and source line', async () => {
    const warnings: string[] = []
    const errors = await registryErrors(
      repo,
      ['services/api/src/errors.ts', 'services/api/src/app.ts'],
      warnings
    )
    expect(warnings).toEqual([])
    expect(
      errors.map((error) => [error.code, error.status, error.line])
    ).toEqual([
      ['acme/issue-closed', 409, 6],
      ['acme/issue-not-found', 404, 2],
      ['acme/old-code', 400, 15],
      ['acme/rate-limited', 429, 10],
    ])
    expect(
      errors.find((error) => error.code === 'acme/old-code')
    ).toMatchObject({
      state: 'renamed',
      renamedTo: 'acme/issue-closed',
    })
  })

  it('reads exported error classes with a literal code', async () => {
    const errors = await classErrors(repo, ['packages/sdk/src/errors.ts'])
    expect(errors).toEqual([
      expect.objectContaining({
        code: 'acme/sdk-timeout',
        status: 408,
        message: 'The request took too long.',
        symbol: 'AcmeTimeoutError',
        source: 'class',
      }),
      expect.objectContaining({
        code: 'acme/sdk-internal',
        status: 500,
        symbol: 'AcmeErrorWithStack',
      }),
    ])
  })

  it('reads codes from OpenAPI error responses through $ref and examples', async () => {
    const { errors, raises } = await openApiErrors(
      repo,
      'services/py/openapi.json'
    )
    expect(errors.map((error) => [error.code, error.status])).toEqual([
      ['RATE_LIMITED', 429],
      ['REPORT_NOT_FOUND', 404],
    ])
    expect([...(raises.get('GET /reports/{reportId}') ?? [])]).toEqual([
      'REPORT_NOT_FOUND',
    ])
  })

  it('links endpoints to the codes their handlers return, through services, and keeps foreign codes as references', async () => {
    const result = await runDiscovery({ directory: repo })
    const byKey = new Map(result.entities.map((entity) => [entity.key, entity]))
    const raises = (key: string) =>
      byKey
        .get(key)
        ?.relations?.filter((relation) => relation.type === 'raises')
        .map((relation) => relation.toKey)
    expect(raises('endpoint:services/api/GET /v1/issues/:issueId')).toEqual([
      'error:services/api/acme/issue-not-found',
    ])
    expect(
      raises('endpoint:services/api/POST /v1/issues/:issueId/close')
    ).toEqual(['error:services/api/acme/issue-closed'])
    // The SDK method raises what the endpoint it implements raises.
    expect(raises('sdk-method:packages/sdk/issues.close')).toEqual([
      'error:services/api/acme/issue-closed',
    ])
    expect(raises('endpoint:./GET /reports/{reportId}')).toEqual([
      'error:./REPORT_NOT_FOUND',
    ])
    // billing/ belongs to another project: a reference, never an entity.
    expect(result.references).toEqual([
      {
        code: 'billing/card-declined',
        path: 'services/api/src/routes/issues.routes.ts',
        from: 'endpoint:services/api/POST /v1/issues/:issueId/close',
      },
    ])
    expect([...byKey.keys()].some((key) => key.includes('card-declined'))).toBe(
      false
    )
    expect(byKey.get('error:services/api/acme/rate-limited')).toMatchObject({
      kind: 'error',
      adapter: 'errors',
      details: {
        code: 'acme/rate-limited',
        domain: 'acme',
        status: 429,
        category: 'rate-limit',
        retryable: true,
        source: 'registry',
      },
    })
  })

  it('treats a code as a reference when policy says another project owns its prefix', async () => {
    const warnings: string[] = []
    const found = await discoverErrors({
      root: repo,
      files: ['services/api/src/errors.ts'],
      openapiFiles: [],
      entities: [],
      ownedPrefixes: ['crm'],
      containerOf: () => 'services/api',
      warnings,
    })
    expect(found.entities).toEqual([])
    expect(found.references.map((reference) => reference.code)).toEqual([
      'acme/issue-closed',
      'acme/issue-not-found',
      'acme/old-code',
      'acme/rate-limited',
    ])
  })

  it('keeps stack traces, database details and raw provider responses out', () => {
    expect(
      safeErrorDetails({
        code: 'acme/x',
        stack: 'Error: at db.ts:1',
        sqlMessage: 'relation does not exist',
        rawResponse: { body: 'provider says' },
        message: 'Shown',
      })
    ).toEqual({ code: 'acme/x', message: 'Shown' })
    expect(
      redactContract({
        example: { code: 'X', stack: 'trace', providerResponse: { id: 1 } },
        properties: { stack: { type: 'string' } },
      })
    ).toEqual({
      example: {
        code: 'X',
        stack: '[redacted]',
        providerResponse: '[redacted]',
      },
      properties: { stack: { type: 'string' } },
    })
  })
})
