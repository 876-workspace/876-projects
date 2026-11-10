import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  repository,
  eventWrite,
  issuesMod,
  tenantsMod,
  sessionsMod,
  policyRepository,
} = vi.hoisted(() => ({
  repository: {
    createNumberedRun: vi.fn(),
    retrieveRunBySourceRef: vi.fn(),
    retrieveRun: vi.fn(),
    updateRun: vi.fn(),
    getModuleState: vi.fn(),
  },
  eventWrite: { emitDeliveryEvent: vi.fn() },
  issuesMod: { resolveIssue: vi.fn(), retrieve: vi.fn() },
  tenantsMod: { resolveTenant: vi.fn() },
  sessionsMod: { resolveTenantSession: vi.fn() },
  policyRepository: { ensurePolicy: vi.fn() },
}))

vi.mock('./delivery.repository.js', () => repository)
vi.mock('./delivery.event-write.js', () => eventWrite)
vi.mock('../issues/index.js', () => issuesMod)
vi.mock('../tenants/index.js', () => tenantsMod)
vi.mock('./delivery.execution-session.js', () => ({
  resolveTenantSession: sessionsMod.resolveTenantSession,
}))
vi.mock('./delivery.policy-repository.js', () => policyRepository)

import * as service from './delivery.service.js'

describe('Run title rule', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tenantsMod.resolveTenant.mockResolvedValue({
      id: 'tenant_1',
      organizationId: 'org_1',
      isDeliveryEnabled: true,
    })
    issuesMod.resolveIssue.mockResolvedValue({
      id: 'iss_1',
      identifier: 'PROJ-1',
      projectId: 'proj_1',
      tenantId: 'tenant_1',
    })
    issuesMod.retrieve.mockResolvedValue({
      data: {
        id: 'iss_1',
        identifier: 'PROJ-1',
        projectId: 'proj_1',
        tenantId: 'tenant_1',
      },
      error: null,
    })
    repository.retrieveRunBySourceRef.mockResolvedValue(null)
    sessionsMod.resolveTenantSession.mockResolvedValue(null)
    policyRepository.ensurePolicy.mockResolvedValue({
      version: 2,
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'all-executions',
      verificationPolicy: 'recommended',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'advisory',
      docsTier1Gate: true,
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
    })
  })

  it('API: Run 1, run #2 and a blank title are refused with projects/run-title-required; Preferences and planning records is accepted', async () => {
    // 1. Run 1 is refused
    const res1 = await service.createRun('org_1', 'PROJ-1', {
      title: 'Run 1',
    })
    expect(res1.error?.code).toBe('projects/run-title-required')
    expect(res1.error?.httpStatus).toBe(422)
    expect(res1.error?.message).toBe(
      'Give the Run a title that says what it delivers.'
    )

    // 2. run #2 is refused
    const res2 = await service.createRun('org_1', 'PROJ-1', {
      title: 'run #2',
    })
    expect(res2.error?.code).toBe('projects/run-title-required')
    expect(res2.error?.httpStatus).toBe(422)

    // 3. blank title is refused
    const res3 = await service.createRun('org_1', 'PROJ-1', {
      title: '',
    })
    expect(res3.error?.code).toBe('projects/run-title-required')
    expect(res3.error?.httpStatus).toBe(422)

    // whitespace-only is refused
    const res3b = await service.createRun('org_1', 'PROJ-1', {
      title: '   ',
    })
    expect(res3b.error?.code).toBe('projects/run-title-required')

    // 4. Preferences and planning records is accepted
    repository.createNumberedRun.mockResolvedValue({
      id: 'imprun_1',
      tenantId: 'tenant_1',
      projectId: 'proj_1',
      issueId: 'iss_1',
      number: 1,
      title: 'Preferences and planning records',
      status: 'ready',
      strategy: 'direct',
      createdAt: 1000n,
      updatedAt: 1000n,
      planPolicy: 'on-demand',
      reportPolicy: 'all-executions',
      verificationPolicy: 'recommended',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'advisory',
      docsTier1Gate: true,
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
      trackingPolicySnapshot: null,
      trackingMode: 'standard',
      stepId: null,
      planId: null,
      planRevisionId: null,
      baseBranch: null,
      workingBranch: null,
      targets: [],
      sourceRef: null,
      executionPattern: null,
      declaredWaitReason: null,
      declaredWaitUntil: null,
      startedAt: null,
      completedAt: null,
      result: null,
      completionSummary: null,
    })
    const res4 = await service.createRun('org_1', 'PROJ-1', {
      title: 'Preferences and planning records',
    })
    expect(res4.error).toBeNull()
    expect(res4.data?.run.title).toBe('Preferences and planning records')
  })

  it('updateRun refuses Run 1, run #2 and blank title when title is provided', async () => {
    const res1 = await service.updateRun('org_1', 'imprun_1', {
      title: 'Run 1',
    })
    expect(res1.error?.code).toBe('projects/run-title-required')

    const res2 = await service.updateRun('org_1', 'imprun_1', {
      title: 'run #2',
    })
    expect(res2.error?.code).toBe('projects/run-title-required')

    const res3 = await service.updateRun('org_1', 'imprun_1', {
      title: '   ',
    })
    expect(res3.error?.code).toBe('projects/run-title-required')
  })
})
