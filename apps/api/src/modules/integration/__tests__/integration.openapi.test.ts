import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import {
  buildIntegrationOpenApi,
  INTEGRATION_OPERATIONS,
} from '../integration.openapi.js'

describe('integration openapi registry', () => {

  it('requires a scope on every operation', () => {
    for (const operation of INTEGRATION_OPERATIONS)
      expect(operation.scopes.length).toBeGreaterThan(0)
  })

  it('exposes bearer security per scope', () => {
    const document = buildIntegrationOpenApi()
    const entry = (
      document.paths['/v1/integration/time-entries'] as Record<
        string,
        { security?: unknown; 'x-required-scopes'?: unknown }
      >
    ).get
    expect(entry.security).toEqual([{ integrationBearer: [] }])
    expect(entry['x-required-scopes']).toEqual(['time:read'])
  })
})

describe('checked-in integration OpenAPI file', () => {
  it('matches the document the API builds', () => {
    const file = readFileSync(
      fileURLToPath(
        new URL('../../../../openapi/integration.json', import.meta.url)
      ),
      'utf8'
    )
    expect(
      file,
      'apps/api/openapi/integration.json is out of date. Run: pnpm --filter @876/projects-api run openapi:export'
    ).toBe(`${JSON.stringify(buildIntegrationOpenApi(), null, 2)}\n`)
  })
})
