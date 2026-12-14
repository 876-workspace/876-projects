import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  create: vi.fn(),
  submit: vi.fn(),
  close: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issueIntake: {
      create: mocks.create,
      submit: mocks.submit,
      close: mocks.close,
    },
  },
}))
import { POST as create } from './route'
import { POST as submit, PATCH as close } from './[formId]/route'

const context = { params: Promise.resolve({ formId: 'intake_1' }) }
const input = {
  requestId: '04adf176-68b4-410b-8cee-75234afd29ed',
  title: 'Need help',
  answers: {},
}
const request = (method: string, payload: unknown) =>
  new Request('http://localhost/test', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1' })
  mocks.create.mockResolvedValue({ data: { id: 'intake_1' }, error: null })
  mocks.submit.mockResolvedValue({
    data: { issueId: 'iss_1', identifier: 'TRI-1' },
    error: null,
  })
  mocks.close.mockResolvedValue({
    data: { id: 'intake_1', closedAt: 1 },
    error: null,
  })
})

describe('Issue intake BFF', () => {
  it('requires settings access to publish and close the workspace’s forms', async () => {
    expect(
      (await create(request('POST', { name: 'New form', questions: [] })))
        .status
    ).toBe(201)
    expect((await close(request('PATCH', {}), context)).status).toBe(200)
    expect(mocks.auth).toHaveBeenLastCalledWith({
      module: 'issues',
      permission: 'settings.edit',
    })
    expect(mocks.create).toHaveBeenCalledWith('org_1', {
      name: 'New form',
      questions: [],
    })
    expect(mocks.close).toHaveBeenCalledWith('org_1', 'intake_1')
  })

  it('rejects destination and identity overrides and sends valid signed submissions to the owning API', async () => {
    expect(
      (await submit(request('POST', { ...input, projectId: 'other' }), context))
        .status
    ).toBe(422)
    expect(
      (
        await submit(
          request('POST', { ...input, creatorUserId: 'other' }),
          context
        )
      ).status
    ).toBe(422)
    mocks.auth.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    expect((await submit(request('POST', input), context)).status).toBe(403)
    expect(mocks.submit).not.toHaveBeenCalled()
    expect((await submit(request('POST', input), context)).status).toBe(201)
    expect(mocks.auth).toHaveBeenLastCalledWith({
      module: 'issues',
      permission: 'issues.create',
    })
    expect(mocks.submit).toHaveBeenCalledWith('org_1', 'intake_1', input)
  })
})
