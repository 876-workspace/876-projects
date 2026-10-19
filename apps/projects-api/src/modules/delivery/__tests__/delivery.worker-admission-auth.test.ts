import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  execution: vi.fn(),
  session: vi.fn(),
  issue: vi.fn(),
}))
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verify,
}))
vi.mock('../delivery.execution-service.js', () => ({
  retrieveExecution: mocks.execution,
  retrieveCheck: vi.fn(),
}))
vi.mock('../../harness-sessions/index.js', () => ({
  retrieveSession: mocks.session,
}))
vi.mock('../../issues/index.js', () => ({ retrieve: mocks.issue }))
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
  mocks.execution.mockResolvedValue({
    data: { id: 'agex_1', harnessSessionId: 'hses_1' },
    error: null,
  })
  mocks.session.mockResolvedValue({
    data: { externalSessionId: 'native_1', harnessKey: 'codex' },
    error: null,
  })
  mocks.issue.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
})

it('limits development_resume to the delegated Execution and its actual native session', async () => {
  const request = {
    organizationId: 'org_1',
    token: 'pjdt_test',
    method: 'POST',
    route: '/delivery/resume',
    params: {},
    body: {
      executionId: 'agex_1',
      ref: 'TRI-2',
      nativeSession: { harness: 'codex', sessionId: 'native_1' },
    },
  }
  expect(await authorizeWorkerRequest(request)).toBe(true)
  expect(
    await authorizeWorkerRequest({
      ...request,
      body: { ...request.body, executionId: 'agex_other' },
    })
  ).toBe(false)
  expect(
    await authorizeWorkerRequest({
      ...request,
      body: {
        ...request.body,
        nativeSession: { harness: 'codex', sessionId: 'stolen' },
      },
    })
  ).toBe(false)
  mocks.issue.mockResolvedValue({ data: { id: 'iss_other' }, error: null })
  expect(await authorizeWorkerRequest(request)).toBe(false)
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
