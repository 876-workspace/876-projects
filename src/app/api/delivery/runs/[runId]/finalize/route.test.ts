import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), finalize: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { runs: { operatorFinalize: mocks.finalize } } },
}))
const { POST } = await import('./route.js')
const context = { params: Promise.resolve({ runId: 'run_1' }) }
const request = (body: unknown) =>
  new Request('http://localhost/api/delivery/runs/run_1/finalize', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.finalize.mockResolvedValue({ data: { id: 'run_1' }, error: null })
})
describe('operator finalization boundary', () => {
  it('uses authenticated organization and user identity with final Task resolutions', async () => {
    const input = {
      result: 'completed',
      completionSummary: 'Discovery verified.',
      taskResolutions: [{ taskId: 'task_1', status: 'completed' }],
    }
    expect((await POST(request(input), context)).status).toBe(200)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'issues.edit',
    })
    expect(mocks.finalize).toHaveBeenCalledWith('org_1', 'run_1', {
      ...input,
      actorUserId: 'usr_1',
    })
  })
  it('rejects forged actor identity and empty completion claims', async () => {
    expect(
      (
        await POST(
          request({
            result: 'completed',
            completionSummary: 'Verified.',
            actorUserId: 'other',
          }),
          context
        )
      ).status
    ).toBe(422)
    expect(
      (
        await POST(
          request({ result: 'completed', completionSummary: ' ' }),
          context
        )
      ).status
    ).toBe(422)
    expect(mocks.finalize).not.toHaveBeenCalled()
  })
  it('does not mutate when access is denied', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(request({}), context)).status).toBe(403)
    expect(mocks.finalize).not.toHaveBeenCalled()
  })
  it('preserves actionable completion blockers for the operator', async () => {
    mocks.finalize.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/completion-blocked',
        message: 'Cannot complete.',
        blockers: [
          {
            kind: 'tasks',
            ids: ['task_1'],
            resolve: 'Resolve remaining Tasks.',
          },
        ],
      },
    })
    const response = await POST(
      request({ result: 'completed', completionSummary: 'Verified.' }),
      context
    )
    expect(response.status).toBe(409)
    expect((await response.json()).error.message).toContain(
      'Resolve remaining Tasks.'
    )
  })
})
