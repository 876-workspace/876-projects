import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ verify: vi.fn() }))
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verify,
}))
const { authorizeWorkerRequest } =
  await import('../delivery.worker-authorization.js')

const grant = {
  object: 'projects.delegation-claims' as const,
  executionId: 'agex_1',
  parentExecutionId: 'agex_0',
  projectId: 'prj_1',
  runId: 'imprun_1',
  issueIds: ['iss_1'],
  capabilities: null,
  expiresAt: 9_999_999_999,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.verify.mockResolvedValue({ data: grant, error: null })
})

function admissionRequest(executionId: string) {
  return {
    organizationId: 'org_1',
    token: 'pjdt_test',
    method: 'GET',
    route: '/delivery/executions/:executionId/admission',
    params: { executionId },
    body: {},
  }
}

describe('worker admission projection reads', () => {
  it('lets a worker read its own admission', async () => {
    await expect(
      authorizeWorkerRequest(admissionRequest('agex_1'))
    ).resolves.toBe(true)
  })

  it('denies reading another execution admission', async () => {
    await expect(
      authorizeWorkerRequest(admissionRequest('agex_other'))
    ).resolves.toBe(false)
  })

  it('denies workers without the self-read capability', async () => {
    mocks.verify.mockResolvedValue({
      data: { ...grant, capabilities: ['run.read'] },
      error: null,
    })
    await expect(
      authorizeWorkerRequest(admissionRequest('agex_1'))
    ).resolves.toBe(false)
  })

  it('denies invalid delegation tokens', async () => {
    mocks.verify.mockResolvedValue({ data: null, error: { code: 'nope' } })
    await expect(
      authorizeWorkerRequest(admissionRequest('agex_1'))
    ).resolves.toBe(false)
  })
})
