import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrieveDecision: vi.fn(),
  updateDecision: vi.fn(),
  retrieveDecisionApproval: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  validateExecution: vi.fn(),
  assertRunMutable: vi.fn(),
  emitDeliveryEvent: vi.fn(),
}))

vi.mock('../delivery.repository.js', () => ({
  retrieveDecision: mocks.retrieveDecision,
  updateDecision: mocks.updateDecision,
  findDecisionKnowledgeSource: async () => null,
}))
vi.mock('../delivery.policy-repository.js', () => ({
  retrieveDecisionApproval: mocks.retrieveDecisionApproval,
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  validateExecution: mocks.validateExecution,
  assertRunMutable: mocks.assertRunMutable,
}))
vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: mocks.emitDeliveryEvent,
  resolveEventActor: () => ({}),
}))

const { assertDecisionApprovalAllowed, isAgentCaller } =
  await import('../delivery.decision-approval.js')
const { updateDecision } = await import('../delivery.plan-service.js')

const existing = {
  id: 'dec_1',
  tenantId: 'ten_1',
  runId: 'run_1',
  planId: null,
  phaseId: null,
  stepId: null,
  title: 'Use queues',
  kind: 'decision',
  createdByUserId: null,
  createdByExecutionId: 'exe_1',
  bodyMarkdown: 'Queue it.',
  status: 'proposed',
  supersededById: null,
  createdAt: 1n,
  updatedAt: 1n,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'run_1', projectId: 'prj_1', issueId: 'iss_1' },
    error: null,
  })
  mocks.validateExecution.mockResolvedValue(null)
  mocks.assertRunMutable.mockReturnValue(null)
  mocks.retrieveDecision.mockResolvedValue(existing)
  mocks.updateDecision.mockImplementation(async (_id, params) => ({
    ...existing,
    ...params,
  }))
})

describe('assertDecisionApprovalAllowed', () => {
  it('blocks an agent accepting or rejecting under the human policy', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    for (const status of ['accepted', 'rejected']) {
      const error = await assertDecisionApprovalAllowed({
        projectId: 'prj_1',
        status,
        executionId: 'exe_1',
        verifiedPersonId: null,
      })
      expect(error?.httpStatus).toBe(403)
      expect(error?.code).toBe('projects/decision-approval-required')
      expect(error?.message).toBe(
        'This project requires a person to approve decisions.'
      )
    }
  })

  it('allows agents to propose under the human policy', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    for (const status of ['proposed', undefined]) {
      expect(
        await assertDecisionApprovalAllowed({
          projectId: 'prj_1',
          status,
          executionId: 'exe_1',
          verifiedPersonId: null,
        })
      ).toBeNull()
    }
  })

  it('requires a person to accept or supersede under every policy', async () => {
    for (const policy of ['agent', null]) {
      mocks.retrieveDecisionApproval.mockResolvedValue(policy)
      for (const status of ['accepted', 'superseded']) {
        const error = await assertDecisionApprovalAllowed({
          projectId: 'prj_1', status, executionId: 'exe_1', verifiedPersonId: null,
        })
        expect(error?.code).toBe('projects/decision-approval-required')
      }
    }
  })

  it('always allows a user, without reading the policy', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    expect(
      await assertDecisionApprovalAllowed({
        projectId: 'prj_1',
        status: 'accepted',
        executionId: null,
        verifiedPersonId: 'usr_1',
      })
    ).toBeNull()
    expect(mocks.retrieveDecisionApproval).not.toHaveBeenCalled()
  })

  it('does not treat a service credential without a verified person as a person', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const error = await assertDecisionApprovalAllowed({
      projectId: 'prj_1',
      status: 'accepted',
      executionId: null,
      verifiedPersonId: null,
    })
    expect(error?.code).toBe('projects/decision-approval-required')
    expect(
      await assertDecisionApprovalAllowed({
        projectId: 'prj_1',
        status: 'accepted',
        executionId: null,
        verifiedPersonId: 'user_1',
      })
    ).toBeNull()
  })

  it('updateDecision accepts only with a verified person, not a bare service call', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const denied = await updateDecision(
      'org_1',
      'dec_1',
      { status: 'accepted' },
      { actorUserId: 'user_1', verifiedPersonId: null }
    )
    expect(denied.error?.code).toBe('projects/decision-approval-required')
    expect(mocks.updateDecision).not.toHaveBeenCalled()
    const allowed = await updateDecision(
      'org_1',
      'dec_1',
      { status: 'accepted' },
      { actorUserId: 'user_1', verifiedPersonId: 'user_1' }
    )
    expect(allowed.error).toBeNull()
  })
})

describe('a missing verified person fails closed', () => {
  it('treats undefined as not a person (old code treated it as a person)', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const error = await assertDecisionApprovalAllowed({
      projectId: 'prj_1',
      status: 'accepted',
      executionId: null,
      // @ts-expect-error the type requires an explicit value
      verifiedPersonId: undefined,
    })
    expect(error?.code).toBe('projects/decision-approval-required')
    const viaService = await updateDecision('org_1', 'dec_1', {
      status: 'accepted',
    })
    expect(viaService.error?.code).toBe('projects/decision-approval-required')
  })
})

describe('isAgentCaller', () => {
  const headers = (values: Record<string, string>) => (name: string) =>
    values[name]
  it('treats MCP, agent sessions and delegated credentials as agents', () => {
    expect(isAgentCaller(headers({ 'x-issue-actor-type': 'agent' }), {})).toBe(
      true
    )
    expect(isAgentCaller(headers({ 'x-876-agent-session': 'exe_1' }), {})).toBe(
      true
    )
    expect(
      isAgentCaller(headers({}), {
        projectsDelegation: { executionId: 'exe_1' },
      })
    ).toBe(true)
  })
  it('reads the agent header trimmed and case-insensitively', () => {
    expect(
      isAgentCaller(headers({ 'x-issue-actor-type': ' Agent ' }), {})
    ).toBe(true)
  })
  it('treats a request with none of those signals as a person', () => {
    expect(isAgentCaller(headers({ 'x-issue-actor-type': 'user' }), {})).toBe(
      false
    )
    expect(isAgentCaller(headers({}), {})).toBe(false)
  })
})

describe('updateDecision approval policy', () => {
  it('rejects an agent caller that names no Execution under the human policy', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const result = await updateDecision(
      'org_1',
      'dec_1',
      { status: 'accepted' },
      { agentCaller: true, verifiedPersonId: null }
    )
    expect(result.error?.code).toBe('projects/decision-approval-required')
    expect(mocks.updateDecision).not.toHaveBeenCalled()
  })

  it('rejects an Execution accepting a Decision under the human policy', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const result = await updateDecision('org_1', 'dec_1', {
      status: 'accepted',
      executionId: 'exe_1',
    })
    expect(result.error?.message).toBe(
      'This project requires a person to approve decisions.'
    )
    expect(mocks.updateDecision).not.toHaveBeenCalled()
  })

  it('blocks an Execution from accepting under the agent policy', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('agent')
    const result = await updateDecision('org_1', 'dec_1', {
      status: 'accepted',
      executionId: 'exe_1',
    })
    expect(result.error?.code).toBe('projects/decision-approval-required')
    expect(mocks.updateDecision).not.toHaveBeenCalled()
  })

  it('lets a user accept under the human policy and appends the note', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const result = await updateDecision(
      'org_1',
      'dec_1',
      { status: 'rejected', reviewNote: 'Too costly.' },
      { verifiedPersonId: 'usr_1' }
    )
    expect(result.error).toBeNull()
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      'dec_1',
      expect.objectContaining({
        status: 'rejected',
        bodyMarkdown: 'Queue it.\n\nReview note: Too costly.',
      })
    )
  })
})

describe('a finished Run stays immutable except for a verified person review', () => {
  const finished = { code: 'projects/run-immutable', httpStatus: 409 }

  it('refuses an agent or bare service call that leaves out the Execution (old code let it through)', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('agent')
    mocks.assertRunMutable.mockReturnValue(finished)
    const agent = await updateDecision(
      'org_1',
      'dec_1',
      { status: 'rejected' },
      { agentCaller: true, verifiedPersonId: null }
    )
    expect(agent.error?.code).toBe('projects/run-immutable')
    const service = await updateDecision(
      'org_1',
      'dec_1',
      { reviewNote: 'Late note.' },
      { verifiedPersonId: null }
    )
    expect(service.error?.code).toBe('projects/run-immutable')
    expect(mocks.updateDecision).not.toHaveBeenCalled()
  })

  it('still lets a verified person review it', async () => {
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    mocks.assertRunMutable.mockReturnValue(finished)
    const person = await updateDecision(
      'org_1',
      'dec_1',
      { status: 'rejected', reviewNote: 'No.' },
      { verifiedPersonId: 'usr_1' }
    )
    expect(person.error).toBeNull()
  })
})
