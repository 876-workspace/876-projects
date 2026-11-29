import { expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'

it('reads and updates organization routing policy through the Projects API', async () => {
  const policy = {
    harnessOrder: ['codex'],
    modelsByHarness: { codex: 'model-key' },
  }
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({
        data: { policy, resolvedModels: { codex: 'native-model' } },
        error: null,
      })
    )
    .mockResolvedValueOnce(Response.json({ data: policy, error: null }))
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })
  expect(
    (await client.agentConfiguration.routing('org')).data?.resolvedModels
  ).toEqual({ codex: 'native-model' })
  expect(
    (await client.agentConfiguration.updateRouting('org', policy)).data
  ).toEqual({ ...policy, profilesByRole: {} })
  expect(String(fetch.mock.calls[0]?.[0])).toContain(
    '/organizations/org/agent-routing'
  )
  expect(fetch.mock.calls[1]?.[1]?.method).toBe('PUT')
})
