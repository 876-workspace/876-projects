import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  authorization: vi.fn(),
  session: vi.fn(),
  admit: vi.fn(),
  execution: vi.fn(),
  run: vi.fn(),
  binding: vi.fn(),
  claim: vi.fn(),
}))
vi.mock('../../harness-sessions/index.js', () => ({
  currentAuthorization: mocks.authorization,
  retrieveSession: mocks.session,
  recordAuthorizedWork: mocks.admit,
  createOrResumeSession: vi.fn(),
  recordAuthorization: vi.fn(),
}))
vi.mock('../../delivery/index.js', () => ({
  retrieveExecution: mocks.execution,
  retrieveRun: mocks.run,
  updateExecution: vi.fn(),
}))
vi.mock('../runtime.binding.service.js', () => ({
  resolveIngestBinding: mocks.binding,
  claimBindingForExecution: mocks.claim,
}))
const service = await import('../runtime.work-authorization.service.js')
const input = {
  projectId: 'project-a',
  harnessSessionId: 'session-a',
  issueId: 'issue-a',
  externalSessionId: 'native-a',
  harnessKey: 'codex-cli',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockResolvedValue({
    data: {
      id: 'session-a',
      status: 'active',
      projectId: 'project-a',
      externalSessionId: 'native-a',
      harnessKey: 'codex',
    },
    error: null,
  })
  mocks.authorization.mockResolvedValue({
    data: {
      events: [],
      permission: { authorizedActions: ['plan'], prohibitions: [] },
    },
    error: null,
  })
  mocks.admit.mockResolvedValue({ data: {}, error: null })
  mocks.binding.mockResolvedValue({ id: 'binding-a' })
})

describe('immediate native session admission', () => {
  it('admits planning without creating or resolving an implementation Run', async () => {
    const admission = await service.authorizeTelemetryWork('org-a', input)
    expect(admission).toEqual({
      data: {
        sessionId: 'session-a',
        issueId: 'issue-a',
        activity: 'Planning',
      },
      error: null,
    })
    expect(mocks.admit).not.toHaveBeenCalled()
    expect(mocks.execution).not.toHaveBeenCalled()
    expect(mocks.run).not.toHaveBeenCalled()
    expect(
      await service.bindAdmittedObserver(
        'org-a',
        'tenant-a',
        'observer-a',
        input,
        admission.data
      )
    ).toBeNull()
    expect(mocks.admit).toHaveBeenCalledWith(
      'org-a',
      'session-a',
      'issue-a',
      'Planning'
    )
    expect(mocks.binding).toHaveBeenCalledWith(
      'tenant-a',
      'observer-a',
      'project-a',
      'native-a'
    )
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it.each([
    { authorizedActions: ['record'], prohibitions: [] },
    { authorizedActions: ['plan'], prohibitions: ['plan'] },
    { authorizedActions: ['implement'], prohibitions: [] },
  ])(
    'does not admit record-only, prohibited work or implementation without its Run',
    async (permission) => {
      mocks.authorization.mockResolvedValue({
        data: { events: [], permission },
        error: null,
      })
      expect(
        await service.authorizeTelemetryWork('org-a', input)
      ).toMatchObject({
        data: null,
        error: { code: 'projects/authorization-denied' },
      })
      expect(mocks.admit).not.toHaveBeenCalled()
    }
  )
  it('denies native identity mismatches before recording admission', async () => {
    const result = await service.authorizeTelemetryWork('org-a', {
      ...input,
      externalSessionId: 'other',
    })
    expect(result).toMatchObject({
      data: null,
      error: {
        code: 'projects/authorization-context-unavailable',
        param: 'externalSessionId',
      },
    })
    expect(result.error?.message).toContain('externalSessionId')
    expect(mocks.authorization).not.toHaveBeenCalled()
    expect(mocks.admit).not.toHaveBeenCalled()
  })

  it('names harnessKey and projectId when work context mismatches', async () => {
    const harnessMismatch = await service.authorizeTelemetryWork('org-a', {
      ...input,
      harnessKey: 'claude-code',
    })
    expect(harnessMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/authorization-context-unavailable',
        param: 'harnessKey',
      },
    })
    expect(harnessMismatch.error?.message).toContain('harnessKey')

    const projectMismatch = await service.authorizeTelemetryWork('org-a', {
      ...input,
      projectId: 'other-project',
    })
    expect(projectMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/authorization-context-unavailable',
        param: 'projectId',
      },
    })
    expect(projectMismatch.error?.message).toContain('projectId')
  })

  it('forwards machineId and harnessVersion when binding and claiming an admitted observer', async () => {
    mocks.claim.mockResolvedValue({
      data: { binding: { id: 'b1' } },
      error: null,
    })
    expect(
      await service.bindAdmittedObserver(
        'org-a',
        'tenant-a',
        'observer-a',
        {
          ...input,
          executionId: 'agex-a',
          machineId: 'mach_1',
          harnessVersion: '0.12.0',
        },
        {
          sessionId: 'session-a',
          issueId: 'issue-a',
          activity: 'Planning',
        }
      )
    ).toBeNull()
    expect(mocks.binding).toHaveBeenCalledWith(
      'tenant-a',
      'observer-a',
      'project-a',
      'native-a',
      { machineId: 'mach_1', harnessVersion: '0.12.0' }
    )
    expect(mocks.claim).toHaveBeenCalledWith('org-a', 'native-a', {
      executionId: 'agex-a',
      harnessSessionId: 'session-a',
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })
  })
})
