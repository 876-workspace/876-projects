/**
 * MCP module-boundary inheritance proof.
 *
 * The Projects MCP server keeps no module taxonomy of its own. Module
 * authority lives at the Projects API boundary (`requireModules`): a
 * missing commercial entitlement or a disabled organization module
 * yields HTTP 403 `{ error: { code: 'projects/forbidden' } }`, and an
 * unresolvable identity/entitlement yields HTTP 503
 * `{ error: { code: 'projects/identity-unavailable' } }`.
 *
 * These tests drive the real operator SDK client (mocked HTTP fetch
 * only) through one representative tool per module family and prove
 * the MCP layer neither bypasses nor masks the service verdict:
 *
 * - the tool result is an error carrying the service code verbatim;
 * - a 403 denial issues exactly one service call (no retry, no
 *   alternate path);
 * - a 503 may be retried by the SDK transport, but every attempt
 *   hits the same guarded URL and the final verdict stays an
 *   availability failure, never a false "not found".
 *
 * Automation has no MCP tool surface, so there is no automation tool
 * to prove inheritance through; every module family with MCP tools
 * is covered here.
 */
import { describe, expect, it, vi } from 'vitest'
import { create876ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import {
  handleCustomModulesList,
  handleIssuePlansGet,
  handleIssuesList,
  handleRunsList,
} from './handlers.js'
import { handleGitHubIssueGet } from './github-tools.js'
import { handleCodePullRequestGet } from './code-tools.js'

const config: Config = {
  apiUrl: 'https://projects-api.test',
  secretKey: 'test-secret',
  organizationId: 'org_1',
  defaultUserId: 'actor_1',
  scopes: ['projects:write'],
}

type Handler = (
  client: Parameters<typeof handleIssuesList>[0],
  config: Config,
  args: unknown
) => Promise<{
  isError?: boolean
  content: Array<{ type: string; text?: string }>
  structuredContent?: unknown
}>

const families: Array<{
  name: string
  handler: Handler
  args: unknown
}> = [
  { name: 'issues', handler: handleIssuesList, args: {} },
  {
    name: 'delivery',
    handler: handleRunsList as Handler,
    args: { ref: 'ISS-1' },
  },
  {
    name: 'documentation',
    handler: handleIssuePlansGet as Handler,
    args: { issue: 'iss_1' },
  },
  {
    name: 'integrations',
    handler: handleGitHubIssueGet as Handler,
    args: { issueId: 'ISS-1', externalLinkId: 'extwi_1' },
  },
  {
    name: 'code',
    handler: handleCodePullRequestGet as Handler,
    args: { issueId: 'ISS-1' },
  },
  { name: 'custom-data', handler: handleCustomModulesList, args: {} },
]

function serviceFetch(status: number, code: string) {
  return vi.fn(async (..._args: unknown[]) =>
    Response.json(
      {
        data: null,
        error: { code, message: `service says ${code}` },
      },
      { status }
    )
  )
}

function operatorClient(fetchImpl: ReturnType<typeof serviceFetch>) {
  return create876ProjectsOperatorClient({
    baseUrl: config.apiUrl,
    credential: {
      headersFor: async () => ({ data: {}, error: null }),
    },
    fetch: fetchImpl as unknown as typeof fetch,
  })
}

function errorCode(result: { structuredContent?: unknown }): unknown {
  const content = result.structuredContent as
    { error?: { code?: unknown } } | undefined
  return content?.error?.code
}

describe('MCP module boundary inheritance', () => {
  it.each(families.map((f) => [f.name, f.handler, f.args] as const))(
    '%s: service 403 module denial surfaces verbatim with one call',
    async (_name, handler, args) => {
      const fetchMock = serviceFetch(403, 'projects/forbidden')
      const client = operatorClient(fetchMock)
      const result = await handler(client, config, args)

      expect(result.isError).toBe(true)
      expect(errorCode(result)).toBe('projects/forbidden')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  )

  it.each([
    ['issues', handleIssuesList, {}],
    ['delivery', handleRunsList as Handler, { ref: 'ISS-1' }],
  ] as const)(
    '%s: service 503 identity failure stays unavailable, not not-found',
    async (_name, handler, args) => {
      const fetchMock = serviceFetch(503, 'projects/identity-unavailable')
      const client = operatorClient(fetchMock)
      const result = await handler(client, config, args)

      expect(result.isError).toBe(true)
      expect(errorCode(result)).toBe('projects/identity-unavailable')
      expect(errorCode(result)).not.toBe('projects/not-found')
      // The SDK transport retries transient 503s; every attempt must
      // hit the same guarded URL rather than an unguarded fallback.
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(1)
      const urls = fetchMock.mock.calls.map((call) => String(call[0]))
      expect(new Set(urls).size).toBe(1)
    }
  )
})
