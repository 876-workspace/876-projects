import { describe, expect, it, vi } from 'vitest'
import { create876WorkspaceServiceClient } from './service.js'
import { testCredential } from './test-credential.js'

vi.mock('server-only', () => ({}))

it('exposes read-only entitlement resources through the Core credential', async () => {
  const { credential, headersFor } = testCredential()
  const transport = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: { app_id: 'rap_projects' }, error: null }))
    .mockResolvedValueOnce(Response.json({ object: 'list', data: [{ key: 'cycles' }], has_more: false, url: '/modules/entitlements' }))
  const client = create876WorkspaceServiceClient({ baseUrl: 'https://core.example', credential, fetch: transport })
  expect(Object.keys(client)).toEqual(['apps', 'modules'])
  expect(Object.keys(client.apps.entitlements)).toEqual(['retrieve'])
  expect(Object.keys(client.modules.entitlements)).toEqual(['list'])
  expect(await client.apps.entitlements.retrieve({ organizationId: 'org_1', appSlug: '876-projects' })).toEqual({ data: { app_id: 'rap_projects' }, error: null })
  expect(await client.modules.entitlements.list('org_1', 'rap_projects')).toMatchObject({ data: { data: [{ key: 'cycles' }] }, error: null })
  expect(transport.mock.calls.map(([url]) => url)).toEqual([
    'https://core.example/organizations/org_1/apps/by-slug/876-projects',
    'https://core.example/modules/entitlements?organizationId=org_1&appId=rap_projects',
  ])
  expect(headersFor).toHaveBeenCalledWith('core')
})
