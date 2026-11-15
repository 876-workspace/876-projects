import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEVELOPMENT_POLICY_DEFAULTS } from './delivery.policy-defaults.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  projectsRetrieve: vi.fn(),
  ensurePolicy: vi.fn(),
  updatePolicy: vi.fn(),
}))

vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../projects/index.js', () => ({
  retrieve: mocks.projectsRetrieve,
}))
vi.mock('./delivery.policy-repository.js', () => ({
  ensurePolicy: mocks.ensurePolicy,
  updatePolicy: mocks.updatePolicy,
}))

const {
  getDevelopmentPolicy,
  adoptTrackingPolicyVersion,
  updateDevelopmentPolicy,
} = await import('./delivery.policy-service.js')
const { updateDevelopmentPolicyBodySchema } =
  await import('./delivery.schemas.js')

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dtp_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    policyVersion: 2,
    trackingMode: 'standard',
    planPolicy: 'on-demand',
    nativeTaskSync: false,
    briefPolicy: 'delegated-only',
    reportPolicy: 'all-executions',
    verificationPolicy: 'recommended',
    docsImpactPolicy: 'required',
    reconciliationPolicy: 'required',
    developmentLinkPolicy: 'when-known',
    childResultVisibility: 'summary',
    repositoryBootstrapPolicy: 'link-if-known',
    transcriptCapture: 'off',
    traceCapture: 'off',
    liveCapture: DEVELOPMENT_POLICY_DEFAULTS.liveCapture,
    captureMainAgent: true,
    captureSubagents: true,
    transcriptRetentionDays: 30,
    traceRetentionDays: 30,
    captureToolPayloads: false,
    workItemRoles: {},
    createdAt: 100n,
    updatedAt: 100n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.projectsRetrieve.mockResolvedValue({
    data: { id: 'prj_1' },
    error: null,
  })
})

describe('development policy live capture', () => {
  it('returns tool-metadata for a policy created with the defaults', async () => {
    mocks.ensurePolicy.mockResolvedValue(row())

    const result = await getDevelopmentPolicy('org_1', 'PROJ')

    expect(result.error).toBeNull()
    expect(result.data?.liveCapture).toBe('tool-metadata')
  })

  it('round-trips an update to off through policy reads', async () => {
    let stored = row({ traceCapture: 'lifecycle' })
    mocks.ensurePolicy.mockImplementation(async () => stored)
    mocks.updatePolicy.mockImplementation(
      async (_projectId: string, patch: Record<string, unknown>) => {
        stored = { ...stored, ...patch }
        return stored
      }
    )
    const input = updateDevelopmentPolicyBodySchema.parse({ liveCapture: 'off' })

    const updated = await updateDevelopmentPolicy('org_1', 'PROJ', input)
    const retrieved = await getDevelopmentPolicy('org_1', 'PROJ')

    expect(updated.error).toBeNull()
    expect(updated.data?.liveCapture).toBe('off')
    expect(retrieved).toEqual(updated)
    expect(retrieved.data?.traceCapture).toBe('lifecycle')
    expect(mocks.updatePolicy).toHaveBeenCalledTimes(1)
    expect(mocks.updatePolicy).toHaveBeenCalledWith('prj_1', {
      liveCapture: 'off',
      updatedAt: expect.any(BigInt),
    })
  })
})

describe('tracking policy versioning', () => {
  it('keeps genuine v1 semantics for pre-existing policies', async () => {
    // The initial v2 migration backfilled reconciliation required onto
    // rows that never chose it; v1 rows resolve to recommended.
    mocks.ensurePolicy.mockResolvedValue(
      row({ policyVersion: 1, reconciliationPolicy: 'required' })
    )
    const result = await getDevelopmentPolicy('org_1', 'PROJ')
    expect(result.error).toBeNull()
    expect(result.data?.policyVersion).toBe(1)
    expect(result.data?.reconciliationPolicy).toBe('recommended')
  })

  it('trusts stored reconciliation policy on v2 rows', async () => {
    mocks.ensurePolicy.mockResolvedValue(
      row({ policyVersion: 2, reconciliationPolicy: 'recommended' })
    )
    const result = await getDevelopmentPolicy('org_1', 'PROJ')
    expect(result.error).toBeNull()
    expect(result.data?.reconciliationPolicy).toBe('recommended')
  })

  it('resolves missing Docs enforcement to the advisory default on v2 rows', async () => {
    mocks.ensurePolicy.mockResolvedValue(row({ policyVersion: 2 }))
    const result = await getDevelopmentPolicy('org_1', 'PROJ')
    expect(result.error).toBeNull()
    expect(result.data?.docsEnforcementPolicy).toBe('advisory')
    expect(result.data?.docsTier1Gate).toBe(true)
  })

  it('preserves an explicit required-for-health opt-in on v2 rows', async () => {
    mocks.ensurePolicy.mockResolvedValue(
      row({
        policyVersion: 2,
        docsEnforcementPolicy: 'required-for-health',
        docsTier1Gate: true,
      })
    )
    const result = await getDevelopmentPolicy('org_1', 'PROJ')
    expect(result.error).toBeNull()
    expect(result.data?.docsEnforcementPolicy).toBe('required-for-health')
    expect(result.data?.docsTier1Gate).toBe(true)
  })

  it('forces advisory Docs enforcement on v1 rows regardless of stored values', async () => {
    mocks.ensurePolicy.mockResolvedValue(
      row({
        policyVersion: 1,
        docsEnforcementPolicy: 'required-for-health',
        docsTier1Gate: true,
      })
    )
    const result = await getDevelopmentPolicy('org_1', 'PROJ')
    expect(result.error).toBeNull()
    expect(result.data?.docsEnforcementPolicy).toBe('advisory')
    expect(result.data?.docsTier1Gate).toBe(false)
  })

  it('rejects policyVersion in ordinary policy updates', () => {
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({ policyVersion: 2 }).success
    ).toBe(false)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({ policyVersion: 1 }).success
    ).toBe(false)
  })

  it('adopts v2 explicitly while preserving other preferences', async () => {
    mocks.ensurePolicy.mockResolvedValue(
      row({
        policyVersion: 1,
        trackingMode: 'light',
        verificationPolicy: 'off',
        reconciliationPolicy: 'recommended',
      })
    )
    mocks.updatePolicy.mockImplementation(
      async (_projectId: string, patch: Record<string, unknown>) => ({
        ...row({
          policyVersion: 1,
          trackingMode: 'light',
          verificationPolicy: 'off',
        }),
        ...patch,
      })
    )
    const result = await adoptTrackingPolicyVersion('org_1', 'PROJ', 2)
    expect(result.error).toBeNull()
    expect(result.data?.policyVersion).toBe(2)
    expect(result.data?.reconciliationPolicy).toBe('required')
    // Unrelated preferences survive adoption.
    expect(result.data?.trackingMode).toBe('light')
    expect(result.data?.verificationPolicy).toBe('off')
    expect(mocks.updatePolicy).toHaveBeenCalledWith(
      'prj_1',
      expect.objectContaining({ policyVersion: 2 })
    )
  })

  it('adoption on an already-v2 policy is a no-op', async () => {
    mocks.ensurePolicy.mockResolvedValue(row({ policyVersion: 2 }))
    const result = await adoptTrackingPolicyVersion('org_1', 'PROJ', 2)
    expect(result.error).toBeNull()
    expect(result.data?.policyVersion).toBe(2)
    expect(mocks.updatePolicy).not.toHaveBeenCalled()
  })
})
