import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  roles: vi.fn(),
  client: vi.fn(),
  run: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/custom-modules/api-access', () => ({
  resolveCallerRoleKeys: mocks.roles,
}))
vi.mock('@/lib/custom-modules/service-with-roles', () => ({
  serviceWithRoleKeys: mocks.client,
}))
import { POST } from './route.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.roles.mockResolvedValue(['risk-editor'])
  mocks.client.mockReturnValue({
    customModules: { runRecordButton: mocks.run },
  })
  mocks.run.mockResolvedValue({ data: { queued: true }, error: null })
})

const params = {
  params: Promise.resolve({ moduleId: 'cmod_1', recordId: 'cmodr_1' }),
}
const request = (requestId: string) =>
  new Request('https://projects.example/api/record', {
    method: 'POST',
    body: JSON.stringify({ ruleId: 'arl_1', requestId }),
  })

it('requires record-edit access and forwards only verified role context and the selected rule', async () => {
  const requestId = '631f705d-40ca-4598-bf90-163caf011195'
  const response = await POST(request(requestId), params)
  expect(response.status).toBe(202)
  expect(mocks.auth).toHaveBeenCalledWith({
    module: ['custom-data', 'automation'],
    permission: 'projects.edit',
  })
  expect(mocks.roles).toHaveBeenCalledWith('usr_1', 'org_1')
  expect(mocks.client).toHaveBeenCalledWith(['risk-editor'])
  expect(mocks.run).toHaveBeenCalledWith(
    'org_1',
    'cmod_1',
    'cmodr_1',
    {
      ruleId: 'arl_1',
      requestId,
    },
    { signal: expect.any(AbortSignal) }
  )
})

it('does not queue a write without permission or with an invalid request ID', async () => {
  mocks.auth.mockResolvedValueOnce({
    response: new Response(null, { status: 403 }),
  })
  expect((await POST(request('unverified'), params)).status).toBe(403)
  expect((await POST(request('unverified'), params)).status).toBe(400)
  expect(mocks.run).not.toHaveBeenCalled()
})
