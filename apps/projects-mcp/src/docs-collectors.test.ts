import { mkdtemp, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  collectErrorRegistry,
  collectOpenApi,
  readCollectorEntry,
  redactContract,
} from './docs-collectors'
import { referenceCollectorForPath } from './docs-reflex-collectors'

describe('bounded authoritative collectors', () => {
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
      expect(await readCollectorEntry(root, 'openapi.json')).toBe('{}')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('selects only bounded supported reference entry points', () => {
    expect(referenceCollectorForPath('src/http/errors.ts')).toBe(
      '876-error-registry'
    )
    expect(referenceCollectorForPath('contracts/openapi.yaml')).toBe('openapi')
    for (const path of [
      'src/utils.ts',
      '.env',
      'src/error.spec.ts',
      'src/routes.ts',
    ])
      expect(referenceCollectorForPath(path)).toBeNull()
  })
})
