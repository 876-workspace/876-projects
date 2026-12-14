import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  record: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.requireAccess }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { executions: { recordExternal: mocks.record } } },
}))
const { POST } = await import('./route.js')

const input = {
  harness: 'codex-cloud', model: 'Recorded model',
  issueId: 'iss_1', pullRequestUrl: 'https://github.com/Org/Repo/pull/7',
  reportMarkdown: 'Report for review.',
}
const call = (body: unknown = input) => POST(
  new Request('https://app.example/api/delivery/runs/run/external-executions', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }),
  { params: Promise.resolve({ runId: 'run' }) }
)
beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireAccess.mockResolvedValue({ orgId: 'org' })
  mocks.record.mockResolvedValue({ data: { id: 'exec_1' }, error: null })
})
describe('POST outside Run evidence', () => {
  it('uses the server-scoped org and records a canonical PR only after authorization', async () => {
    expect((await call()).status).toBe(201)
    expect(mocks.requireAccess).toHaveBeenCalledWith({ module: 'delivery', permission: 'delivery.manage' })
    expect(mocks.record).toHaveBeenCalledWith('org', 'run', expect.objectContaining({
      pullRequestUrl: 'https://github.com/org/repo/pull/7',
    }))
  })

  it('rejects caller-supplied organization identifiers and forbidden users', async () => {
    expect((await call({ ...input, orgId: 'other' })).status).toBe(422)
    mocks.requireAccess.mockResolvedValue({ response: new Response(null, { status: 403 }) })
    expect((await call()).status).toBe(403)
    expect(mocks.record).not.toHaveBeenCalled()
  })
})
