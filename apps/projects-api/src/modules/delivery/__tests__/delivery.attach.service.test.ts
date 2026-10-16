import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  verifyDelegationToken: vi.fn(),
  retrieveExecution: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  endSuperseded: vi.fn(),
  bindIdentity: vi.fn(),
  registerObserver: vi.fn(),
  mintObserverCredential: vi.fn(),
}))
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
}))
vi.mock('../delivery.execution-service.js', () => ({
  retrieveExecution: mocks.retrieveExecution,
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../../runtime/runtime.binding.service.js', () => ({
  endSupersededExecutionBinding: mocks.endSuperseded,
}))
vi.mock('../../runtime/runtime.evidence.service.js', () => ({
  bindEvidenceIdentity: mocks.bindIdentity,
}))
vi.mock('../../runtime/runtime.observer.service.js', () => ({
  registerObserver: mocks.registerObserver,
  mintObserverCredential: mocks.mintObserverCredential,
}))

import { attachExecutionNativeSession } from '../delivery.attach.service.js'

const BODY = {
  delegationToken: 'tok_worker',
  nativeSessionId: 'thr_123',
  harnessKey: 'codex',
}

function ok(data: unknown) {
  return { data, error: null }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue(ok({ id: 'ten_1' }))
  mocks.verifyDelegationToken.mockResolvedValue(
    ok({
      object: 'projects.delegation-claims',
      executionId: 'agex_1',
      parentExecutionId: 'agex_0',
      projectId: 'prj_1',
      runId: 'imprun_1',
      issueIds: ['iss_1'],
      capabilities: null,
      expiresAt: 9_999_999_999,
    })
  )
  mocks.retrieveExecution.mockResolvedValue(
    ok({
      id: 'agex_1',
      runId: 'imprun_1',
      status: 'running',
      harnessSessionId: 'hses_1',
    })
  )
  mocks.registerObserver.mockResolvedValue(ok({ id: 'rtobs_1' }))
  mocks.endSuperseded.mockResolvedValue(undefined)
  mocks.bindIdentity.mockResolvedValue(true)
  mocks.mintObserverCredential.mockResolvedValue(
    ok({ id: 'cred_9', token: 'pjrt_secret', scopes: [], expiresAt: 1 })
  )
})

describe('attachExecutionNativeSession', () => {
  it('binds a native session from the delegation token, never worker assertions', async () => {
    const result = await attachExecutionNativeSession('org_1', 'agex_1', BODY)
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      organizationId: 'org_1',
      projectId: 'prj_1',
      runId: 'imprun_1',
      executionId: 'agex_1',
      harnessSessionId: 'hses_1',
      harnessKey: 'codex-cli',
      observerId: 'rtobs_1',
      observerIncarnation: 'cred_9',
      capabilityRevision: 1,
      credential: 'pjrt_secret',
    })
    expect(mocks.registerObserver).toHaveBeenCalledWith('org_1', {
      externalSessionId: 'thr_123',
      harnessKey: 'codex',
      harnessVersion: undefined,
      projectId: 'prj_1',
      adapterInstanceId: 'agex_1',
      executionId: 'agex_1',
    })
    expect(mocks.endSuperseded).toHaveBeenCalledWith(
      'ten_1',
      'agex_1',
      'thr_123'
    )
    expect(mocks.bindIdentity).toHaveBeenCalledWith(
      'ten_1',
      'agex_1',
      null,
      null
    )
  })

  it('fails attach when evidence identity cannot bind', async () => {
    mocks.bindIdentity.mockResolvedValue(false)
    const result = await attachExecutionNativeSession('org_1', 'agex_1', BODY)
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-binding-invalid')
  })

  it('rejects cross-execution tokens and terminal executions', async () => {
    mocks.verifyDelegationToken.mockResolvedValue(
      ok({
        object: 'projects.delegation-claims',
        executionId: 'agex_other',
        parentExecutionId: null,
        projectId: 'prj_1',
        runId: 'imprun_1',
        issueIds: [],
        capabilities: null,
        expiresAt: 9_999_999_999,
      })
    )
    const cross = await attachExecutionNativeSession('org_1', 'agex_1', BODY)
    expect(cross.data).toBeNull()
    expect(cross.error?.code).toBe('projects/delegation-token-invalid')

    mocks.verifyDelegationToken.mockResolvedValue(
      ok({
        object: 'projects.delegation-claims',
        executionId: 'agex_1',
        parentExecutionId: null,
        projectId: 'prj_1',
        runId: 'imprun_1',
        issueIds: [],
        capabilities: null,
        expiresAt: 9_999_999_999,
      })
    )
    mocks.retrieveExecution.mockResolvedValue(
      ok({
        id: 'agex_1',
        runId: 'imprun_1',
        status: 'completed',
        harnessSessionId: 'hses_1',
      })
    )
    const terminal = await attachExecutionNativeSession('org_1', 'agex_1', BODY)
    expect(terminal.data).toBeNull()
    expect(terminal.error?.code).toBe('projects/invalid-request')
  })

  it('propagates observer registration and mint failures', async () => {
    mocks.registerObserver.mockResolvedValue({
      data: null,
      error: { code: 'projects/authorization-denied' },
    })
    const denied = await attachExecutionNativeSession('org_1', 'agex_1', BODY)
    expect(denied.data).toBeNull()
    expect(denied.error?.code).toBe('projects/authorization-denied')

    mocks.registerObserver.mockResolvedValue(ok({ id: 'rtobs_1' }))
    mocks.mintObserverCredential.mockResolvedValue({
      data: null,
      error: { code: 'projects/runtime-credential-invalid' },
    })
    const mintFailed = await attachExecutionNativeSession(
      'org_1',
      'agex_1',
      BODY
    )
    expect(mintFailed.data).toBeNull()
    expect(mintFailed.error?.code).toBe('projects/runtime-credential-invalid')
  })
})
