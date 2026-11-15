import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEVELOPMENT_POLICY_DEFAULTS } from '../delivery.policy-defaults.js'
import {
  CHECK_STATUSES,
  createCheckBodySchema,
  listChecksQuerySchema,
  updateCheckBodySchema,
  updateDevelopmentPolicyBodySchema,
  verificationToolchainSchema,
} from '../delivery.schemas.js'
import {
  resolveTrackingRequirements,
  verificationOutcome,
  type RunCompletionState,
} from '../delivery.completion.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  retrieveProject: vi.fn(),
  listChecksByRun: vi.fn(),
  retrieveCheck: vi.fn(),
  createCheck: vi.fn(),
  updateCheck: vi.fn(),
  ensurePolicy: vi.fn(),
  updatePolicy: vi.fn(),
  retrieveVerificationReuse: vi.fn(),
  emitDeliveryEvent: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
}))
vi.mock('../../projects/index.js', () => ({
  retrieve: mocks.retrieveProject,
}))
vi.mock('../delivery.repository.js', () => ({
  listChecksByRun: mocks.listChecksByRun,
  retrieveCheck: mocks.retrieveCheck,
  createCheck: mocks.createCheck,
  updateCheck: mocks.updateCheck,
}))
vi.mock('../delivery.policy-repository.js', () => ({
  ensurePolicy: mocks.ensurePolicy,
  updatePolicy: mocks.updatePolicy,
  retrieveVerificationReuse: mocks.retrieveVerificationReuse,
}))
vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: mocks.emitDeliveryEvent,
  resolveEventActor: vi.fn(() => ({})),
}))

const executionService = await import('../delivery.execution-service.js')
const policyService = await import('../delivery.policy-service.js')

const SAMPLE_TOOLCHAIN = {
  node: 'v22.12.0',
  pnpm: '10.2.0',
  tsc: '5.8.2',
  vitest: '3.2.4',
  platform: 'linux-x64',
}

function makeCheckRow(
  overrides: Partial<{
    id: string
    tenantId: string
    runId: string
    stepId: string | null
    briefId: string | null
    executionId: string | null
    name: string
    kind: string
    level: string
    command: string
    status: string
    summary: string
    testCount: number | null
    failureCount: number | null
    durationMs: number | null
    externalUrl: string | null
    verifiedAt: bigint | null
    evidenceProvenance: string | null
    fingerprint: string | null
    machineId: string | null
    exitCode: number | null
    startedAt: bigint | null
    finishedAt: bigint | null
    toolchain: unknown
    outputDigest: string | null
    createdAt: bigint
    updatedAt: bigint
  }> = {}
) {
  return {
    id: 'chk_1',
    tenantId: 'ten_1',
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    executionId: null,
    name: 'unit tests',
    kind: 'unit-test',
    level: 'worker',
    command: 'pnpm --filter ./apps/api test',
    status: 'pending',
    summary: '',
    testCount: null,
    failureCount: null,
    durationMs: null,
    externalUrl: null,
    verifiedAt: null,
    evidenceProvenance: null,
    fingerprint: null,
    machineId: null,
    exitCode: null,
    startedAt: null,
    finishedAt: null,
    toolchain: null,
    outputDigest: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

function makePolicyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pol_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    ...DEVELOPMENT_POLICY_DEFAULTS,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

function makeCompletionState(
  status: string,
  verificationPolicy: 'off' | 'recommended' | 'required'
): RunCompletionState {
  return {
    run: {
      id: 'imprun_1',
      strategy: 'solo',
      trackingPolicySnapshot: {
        version: 2,
        trackingMode: 'standard',
        planPolicy: 'on-demand',
        reportPolicy: 'all-executions',
        verificationPolicy,
        docsImpactPolicy: 'off',
        docsEnforcementPolicy: 'advisory',
        docsTier1Gate: false,
        reconciliationPolicy: 'off',
        developmentLinkPolicy: 'off',
      },
    },
    steps: [],
    taskAttempts: [],
    criteria: [],
    checks: [{ id: 'chk_1', status }],
    executions: [],
    developmentLinks: [],
    touchedEntities: [],
    staleBindings: { possiblyStale: 0, needsReview: 0 },
    reports: [],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'imprun_1', projectId: 'prj_1', issueId: 'iss_1' },
    error: null,
  })
  mocks.retrieveProject.mockResolvedValue({
    data: { id: 'prj_1' },
    error: null,
  })
  mocks.retrieveVerificationReuse.mockResolvedValue('allowed')
  mocks.createCheck.mockImplementation(async (params: unknown) => params)
  mocks.updateCheck.mockImplementation(
    async (_tenant: string, _id: string, params: Record<string, unknown>) =>
      makeCheckRow(params)
  )
})

describe('verification evidence schemas', () => {
  it('supports running and could-not-run statuses plus toolchain and fingerprint fields', () => {
    expect(CHECK_STATUSES).toEqual([
      'pending',
      'running',
      'passed',
      'failed',
      'could-not-run',
      'skipped',
      'waived',
    ])

    expect(
      verificationToolchainSchema.safeParse({
        node: 'v22.12.0',
        pnpm: null,
        platform: 'linux-x64',
      }).success
    ).toBe(true)

    expect(
      createCheckBodySchema.safeParse({
        name: 'typecheck',
        kind: 'typecheck',
        status: 'running',
        fingerprint: 'sha256:abc123',
        machineId: 'mach_1',
        exitCode: null,
        startedAt: 1700000000,
        finishedAt: null,
        toolchain: SAMPLE_TOOLCHAIN,
        outputDigest: 'sha256:out999',
      }).success
    ).toBe(true)

    expect(
      updateCheckBodySchema.safeParse({
        status: 'could-not-run',
        exitCode: 127,
        finishedAt: 1700000042,
        outputDigest: 'sha256:err127',
      }).success
    ).toBe(true)

    expect(
      listChecksQuerySchema.safeParse({ fingerprint: 'sha256:abc123' }).success
    ).toBe(true)
    expect(listChecksQuerySchema.safeParse({ fingerprint: '   ' }).success).toBe(
      false
    )
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({ verificationReuse: 'never' })
        .success
    ).toBe(true)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({ verificationReuse: 'always' })
        .success
    ).toBe(false)
  })
})

describe('verification lifecycle and timestamps', () => {
  it('persists running -> passed evidence and stamps verifiedAt only on passed/failed', async () => {
    const started = await executionService.createCheck('org_1', 'imprun_1', {
      name: 'unit suite',
      kind: 'unit-test',
      status: 'running',
      fingerprint: 'sha256:tree1',
      machineId: 'mach_local',
      startedAt: 1700000100,
      toolchain: SAMPLE_TOOLCHAIN,
    })

    expect(started.error).toBeNull()
    expect(started.data).toMatchObject({
      status: 'running',
      fingerprint: 'sha256:tree1',
      machineId: 'mach_local',
      exitCode: null,
      startedAt: 1700000100,
      finishedAt: null,
      toolchain: SAMPLE_TOOLCHAIN,
      outputDigest: null,
      verifiedAt: null,
    })
    expect(mocks.createCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'running',
        startedAt: 1700000100n,
        finishedAt: null,
        verifiedAt: null,
        toolchain: SAMPLE_TOOLCHAIN,
      })
    )

    mocks.retrieveCheck.mockResolvedValue(
      makeCheckRow({
        status: 'running',
        fingerprint: 'sha256:tree1',
        machineId: 'mach_local',
        startedAt: 1700000100n,
        toolchain: SAMPLE_TOOLCHAIN,
        verifiedAt: null,
      })
    )

    const finished = await executionService.updateCheck('org_1', 'chk_1', {
      status: 'passed',
      exitCode: 0,
      finishedAt: 1700000125,
      outputDigest: 'sha256:digest0',
      durationMs: 25000,
    })

    expect(finished.error).toBeNull()
    expect(finished.data).toMatchObject({
      status: 'passed',
      exitCode: 0,
      finishedAt: 1700000125,
      outputDigest: 'sha256:digest0',
    })
    expect(finished.data?.verifiedAt).not.toBeNull()
    expect(mocks.emitDeliveryEvent).toHaveBeenCalledWith(
      'ten_1',
      expect.objectContaining({ eventType: 'verification.passed' })
    )
  })

  it('does not stamp verifiedAt on could-not-run checks', async () => {
    const created = await executionService.createCheck('org_1', 'imprun_1', {
      name: 'integration suite',
      kind: 'integration-test',
      status: 'could-not-run',
      fingerprint: 'sha256:tree2',
      exitCode: 127,
      startedAt: 1700000200,
      finishedAt: 1700000201,
    })

    expect(created.error).toBeNull()
    expect(created.data?.status).toBe('could-not-run')
    expect(created.data?.verifiedAt).toBeNull()

    mocks.retrieveCheck.mockResolvedValue(makeCheckRow({ status: 'running' }))
    const updated = await executionService.updateCheck('org_1', 'chk_1', {
      status: 'could-not-run',
      summary: 'Test harness unavailable in environment',
    })

    expect(updated.error).toBeNull()
    expect(updated.data?.status).toBe('could-not-run')
    expect(updated.data?.verifiedAt).toBeNull()
  })
})

describe('verification freshness computation', () => {
  it('omits fresh when fingerprint query parameter is omitted', async () => {
    const row = makeCheckRow({
      status: 'passed',
      fingerprint: 'sha256:tree1',
      verifiedAt: 1700000050n,
    })
    mocks.listChecksByRun.mockResolvedValue([row])
    mocks.retrieveCheck.mockResolvedValue(row)

    const listResult = await executionService.listChecks('org_1', 'imprun_1')
    const retrieveResult = await executionService.retrieveCheck(
      'org_1',
      'chk_1'
    )

    expect(listResult.error).toBeNull()
    expect(listResult.data).toHaveLength(1)
    expect('fresh' in listResult.data![0]).toBe(false)
    expect(retrieveResult.error).toBeNull()
    expect('fresh' in retrieveResult.data!).toBe(false)
    expect(mocks.retrieveVerificationReuse).not.toHaveBeenCalled()
  })

  it('computes fresh=true on fingerprint match and fresh=false on mismatch or missing fingerprint', async () => {
    const matching = makeCheckRow({
      id: 'chk_match',
      status: 'passed',
      fingerprint: 'sha256:current',
    })
    const stale = makeCheckRow({
      id: 'chk_stale',
      status: 'passed',
      fingerprint: 'sha256:older',
    })
    const withoutFingerprint = makeCheckRow({
      id: 'chk_none',
      status: 'passed',
      fingerprint: null,
    })
    mocks.listChecksByRun.mockResolvedValue([
      matching,
      stale,
      withoutFingerprint,
    ])

    const listResult = await executionService.listChecks('org_1', 'imprun_1', {
      fingerprint: 'sha256:current',
    })

    expect(listResult.error).toBeNull()
    expect(listResult.data?.map((c) => [c.id, c.fresh])).toEqual([
      ['chk_match', true],
      ['chk_stale', false],
      ['chk_none', false],
    ])
    expect(mocks.retrieveVerificationReuse).toHaveBeenCalledTimes(1)

    mocks.retrieveCheck.mockResolvedValue(matching)
    const matchSingle = await executionService.retrieveCheck('org_1', 'chk_match', {
      fingerprint: 'sha256:current',
    })
    expect(matchSingle.data?.fresh).toBe(true)

    mocks.retrieveCheck.mockResolvedValue(stale)
    const staleSingle = await executionService.retrieveCheck('org_1', 'chk_stale', {
      fingerprint: 'sha256:current',
    })
    expect(staleSingle.data?.fresh).toBe(false)
  })

  it('forces fresh=false when project verificationReuse policy is never', async () => {
    mocks.retrieveVerificationReuse.mockResolvedValue('never')
    const matching = makeCheckRow({
      id: 'chk_match',
      status: 'passed',
      fingerprint: 'sha256:current',
    })
    mocks.listChecksByRun.mockResolvedValue([matching])
    mocks.retrieveCheck.mockResolvedValue(matching)

    const listResult = await executionService.listChecks('org_1', 'imprun_1', {
      fingerprint: 'sha256:current',
    })
    const retrieveResult = await executionService.retrieveCheck(
      'org_1',
      'chk_match',
      { fingerprint: 'sha256:current' }
    )

    expect(listResult.data?.[0]?.fresh).toBe(false)
    expect(retrieveResult.data?.fresh).toBe(false)
  })
})

describe('completion handling for could-not-run and running checks', () => {
  it('treats could-not-run as not-run / required-missing instead of failed', () => {
    expect(
      verificationOutcome(makeCompletionState('could-not-run', 'recommended'))
    ).toBe('not-run')
    expect(
      verificationOutcome(makeCompletionState('could-not-run', 'required'))
    ).toBe('required-missing')

    const requirements = resolveTrackingRequirements(
      makeCompletionState('could-not-run', 'required')
    )
    expect(
      requirements.find((req) => req.kind === 'verification')
    ).toMatchObject({
      kind: 'verification',
      state: 'missing',
    })

    const advisoryRequirements = resolveTrackingRequirements(
      makeCompletionState('could-not-run', 'recommended')
    )
    expect(
      advisoryRequirements.find((req) => req.kind === 'verification')
    ).toMatchObject({
      kind: 'verification',
      state: 'pending',
    })
  })

  it('treats running checks as not-run / required-missing outcome and pending requirement', () => {
    expect(
      verificationOutcome(makeCompletionState('running', 'recommended'))
    ).toBe('not-run')
    expect(
      verificationOutcome(makeCompletionState('running', 'required'))
    ).toBe('required-missing')

    const requirements = resolveTrackingRequirements(
      makeCompletionState('running', 'required')
    )
    expect(
      requirements.find((req) => req.kind === 'verification')
    ).toMatchObject({
      kind: 'verification',
      state: 'pending',
    })
  })
})

describe('development policy verificationReuse', () => {
  it('defaults verificationReuse to allowed and persists updates to never', async () => {
    expect(DEVELOPMENT_POLICY_DEFAULTS.verificationReuse).toBe('allowed')

    mocks.ensurePolicy.mockResolvedValue(makePolicyRow())
    const fetched = await policyService.getDevelopmentPolicy('org_1', 'prj_1')
    expect(fetched.error).toBeNull()
    expect(fetched.data?.verificationReuse).toBe('allowed')

    mocks.updatePolicy.mockResolvedValue(
      makePolicyRow({ verificationReuse: 'never' })
    )
    const updated = await policyService.updateDevelopmentPolicy(
      'org_1',
      'prj_1',
      { verificationReuse: 'never' }
    )
    expect(updated.error).toBeNull()
    expect(updated.data?.verificationReuse).toBe('never')
    expect(mocks.updatePolicy).toHaveBeenCalledWith(
      'prj_1',
      expect.objectContaining({ verificationReuse: 'never' })
    )
  })
})
