import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionRule } from '@876/projects/contracts'
import { DEVELOPMENT_POLICY_DEFAULTS } from '../delivery.policy-defaults.js'
import { updateDevelopmentPolicyBodySchema } from '../delivery.schemas.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveProject: vi.fn(),
  ensurePolicy: vi.fn(),
  updatePolicy: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../../projects/index.js', () => ({ retrieve: mocks.retrieveProject }))
vi.mock('../delivery.policy-repository.js', () => ({
  ensurePolicy: mocks.ensurePolicy,
  updatePolicy: mocks.updatePolicy,
}))

const policyService = await import('../delivery.policy-service.js')

const rule: ExecutionRule = {
  match: { paths: ['apps/api/src/billing/**'], dataLevels: ['restricted'] },
  require: {
    providers: { allow: ['anthropic', 'openai'] },
    dataTreatment: { noTrainingOnInputs: true },
    harnessFamilies: ['claude', 'codex'],
    reviewer: { modelFamilies: ['claude-opus*'], independent: true },
  },
  reason: 'Restricted billing code stays with frontier providers.',
}

const policyRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'pol_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  ...DEVELOPMENT_POLICY_DEFAULTS,
  createdAt: 1000n,
  updatedAt: 1000n,
  ...overrides,
})

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.retrieveProject.mockResolvedValue({
    data: { id: 'prj_1' },
    error: null,
  })
})

describe('development policy execution rules', () => {
  it('starts a project with no rules', async () => {
    expect(DEVELOPMENT_POLICY_DEFAULTS.executionRules).toEqual([])
    mocks.ensurePolicy.mockResolvedValue(policyRow())
    const fetched = await policyService.getDevelopmentPolicy('org_1', 'prj_1')
    expect(fetched.data?.executionRules).toEqual([])
  })

  it('stores and returns an ordered rule list', async () => {
    const second: ExecutionRule = {
      match: {},
      require: { providers: { deny: ['deepseek'] } },
      reason: 'No DeepSeek anywhere.',
    }
    mocks.ensurePolicy.mockResolvedValue(policyRow())
    mocks.updatePolicy.mockResolvedValue(
      policyRow({ executionRules: [rule, second] })
    )
    const updated = await policyService.updateDevelopmentPolicy(
      'org_1',
      'prj_1',
      { executionRules: [rule, second] }
    )
    expect(updated.error).toBeNull()
    expect(updated.data?.executionRules).toEqual([rule, second])
    expect(mocks.updatePolicy).toHaveBeenCalledWith(
      'prj_1',
      expect.objectContaining({ executionRules: [rule, second] })
    )
  })

  it('clears the rules with an empty list', async () => {
    mocks.ensurePolicy.mockResolvedValue(policyRow({ executionRules: [rule] }))
    mocks.updatePolicy.mockResolvedValue(policyRow({ executionRules: [] }))
    const updated = await policyService.updateDevelopmentPolicy(
      'org_1',
      'prj_1',
      { executionRules: [] }
    )
    expect(updated.data?.executionRules).toEqual([])
  })

  it('validates rules on the update body', () => {
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({ executionRules: [rule] })
        .success
    ).toBe(true)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        executionRules: [{ match: {}, require: {}, reason: '' }],
      }).success
    ).toBe(false)
    expect(
      updateDevelopmentPolicyBodySchema.safeParse({
        executionRules: [
          {
            require: { providers: { allow: ['a'], block: ['b'] } },
            reason: 'r',
          },
        ],
      }).success
    ).toBe(false)
  })
})
