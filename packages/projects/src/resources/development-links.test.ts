import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential'
vi.mock('server-only', () => ({}))
import { create876ProjectsClient } from '../client'

const row = {
  object: 'development-link',
  id: 'devl_1',
  tenantId: 'tenant_1',
  workItemId: 'iss_1',
  kind: 'commit',
  url: 'https://github.com/org/repo/commit/abc',
  label: null,
  externalId: 'abc',
  state: null,
  implementationRunId: 'imprun_1',
  agentExecutionId: 'agex_1',
  repositoryId: 'repo_1',
  metadata: null,
  createdAt: 1700000000,
  updatedAt: 1700000000,
}
function response(data: unknown) {
  return new Response(JSON.stringify({ data, error: null }), {
    headers: { 'content-type': 'application/json' },
  })
}
function setup(data: unknown) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(response(data))
  const client = create876ProjectsClient({
    baseUrl: 'https://projects.test',
    credential: testCredential().credential,
    fetch,
  })
  return { fetch, client }
}
describe('development link execution transport', () => {
  it('sends execution/run/repository IDs in strict create body', async () => {
    const { client, fetch } = setup(row)
    const input = {
      kind: 'commit' as const,
      url: row.url,
      agentExecutionId: 'agex_1',
      implementationRunId: 'imprun_1',
      repositoryId: 'repo_1',
    }
    const result = await client.developmentLinks.create(
      'org/1',
      'PROJ-1',
      input
    )
    expect(result.data?.agentExecutionId).toBe('agex_1')
    expect(fetch.mock.calls[0][0]).toBe(
      'https://projects.test/v1/organizations/org%2F1/issues/PROJ-1/development-links'
    )
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual(input)
  })
  it('transports explicit clearing without dropping null', async () => {
    const { client, fetch } = setup({ ...row, agentExecutionId: null })
    await client.developmentLinks.update('org_1', 'devl_1', {
      agentExecutionId: null,
    })
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      agentExecutionId: null,
    })
  })
  it('preserves compatibility for old server responses without execution field', async () => {
    const { agentExecutionId: omitted, ...legacy } = row
    const { client } = setup(legacy)
    const result = await client.developmentLinks.create('org_1', 'PROJ-1', {
      kind: 'commit',
      url: row.url,
    })
    expect(omitted).toBe('agex_1')
    expect(result.error).toBeNull()
    expect(result.data?.agentExecutionId).toBeNull()
  })
})
