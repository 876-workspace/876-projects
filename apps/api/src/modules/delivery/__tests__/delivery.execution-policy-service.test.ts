import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionRule } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  shared: { resolveEnabledTenant: vi.fn() },
  repository: {
    retrieveExecution: vi.fn(),
    retrieveRun: vi.fn(),
    retrieveBrief: vi.fn(),
  },
  policyRepository: { retrieveExecutionRules: vi.fn() },
  accountsRepository: { findAccountByRef: vi.fn() },
  aiCatalog: {
    attributeExecutionRuntime: vi.fn(),
    findModelFamilyAncestors: vi.fn(),
  },
  issues: { retrieve: vi.fn() },
  attribution: { getAttribution: vi.fn() },
  events: { emitDeliveryEvent: vi.fn() },
  db: { prisma: { executionRuntimeBinding: { findUnique: vi.fn() } } },
}))

vi.mock('../delivery.service.js', () => mocks.shared)
vi.mock('../delivery.repository.js', () => mocks.repository)
vi.mock('../delivery.policy-repository.js', () => mocks.policyRepository)
vi.mock('../delivery.accounts-repository.js', () => mocks.accountsRepository)
vi.mock('../../ai-catalog/index.js', () => mocks.aiCatalog)
vi.mock('../../issues/index.js', () => mocks.issues)
vi.mock('../delivery.attribution.js', () => mocks.attribution)
vi.mock('../delivery.event-write.js', () => mocks.events)
vi.mock('../../../db/index.js', () => mocks.db)

const { checkAcceptance, checkDelegation, checkEligibility } =
  await import('../delivery.execution-policy-service.js')

const billingRule: ExecutionRule = {
  match: { paths: ['apps/api/src/billing/**'] },
  require: {
    providers: { allow: ['anthropic', 'openai'] },
    dataTreatment: { noTrainingOnInputs: true },
    reviewer: { modelFamilies: ['claude-opus*'], independent: true },
  },
  reason: 'Billing code only goes to frontier providers that do not train.',
}

const run = { id: 'run_1', projectId: 'prj_1', issueId: 'iss_1' }

/** A fake plan source: plan defaults by plan id. */
const fakePlans = (defaults: Record<string, boolean | null>) => ({
  plans: {
    trainsOnInputsByDefault: vi.fn(
      async (_tenantId: string, planId: string) => defaults[planId] ?? null
    ),
  },
})

const attributionFor: Record<string, object> = {
  'claude-opus-5': {
    modelDeveloperOrgKey: 'anthropic',
    modelProviderKey: 'anthropic',
    gatewayProviderKey: null,
  },
  'deepseek-v4': {
    modelDeveloperOrgKey: 'deepseek',
    modelProviderKey: 'deepseek',
    gatewayProviderKey: 'openrouter',
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  mocks.policyRepository.retrieveExecutionRules.mockResolvedValue([billingRule])
  mocks.issues.retrieve.mockResolvedValue({
    data: { labels: [{ name: 'security' }], type: { key: 'bug' } },
    error: null,
  })
  mocks.aiCatalog.attributeExecutionRuntime.mockImplementation(
    async (_tenantId: string, input: { rawModelIdentifier: string }) =>
      attributionFor[input.rawModelIdentifier] ?? {
        modelDeveloperOrgKey: null,
        modelProviderKey: null,
        gatewayProviderKey: null,
      }
  )
  mocks.events.emitDeliveryEvent.mockResolvedValue(undefined)
  mocks.aiCatalog.findModelFamilyAncestors.mockResolvedValue(null)
})

describe('checkDelegation', () => {
  const input = (model: string | null) => ({
    run,
    brief: {
      id: 'brf_1',
      scopePaths: ['apps/api/src/billing/**'],
      dataLevel: 'restricted' as const,
    },
    target: { harness: 'opencode', model },
  })

  it('refuses a restricted path on a DeepSeek route, naming the rule and recording it', async () => {
    const result = await checkDelegation('org_1', input('deepseek-v4'))
    expect(result.error?.code).toBe('projects/execution-policy-refused')
    expect(result.error?.message).toContain('Execution rule 1')
    expect(result.error?.message).toContain('deepseek')
    expect(result.error?.message).toContain(billingRule.reason)
    expect(result.error?.details).toMatchObject({
      phase: 'delegation',
      violations: expect.arrayContaining([
        expect.objectContaining({ ruleIndex: 0 }),
      ]),
    })
    expect(mocks.events.emitDeliveryEvent).toHaveBeenCalledWith(
      'tnt_1',
      expect.objectContaining({
        eventType: 'execution-policy.refused',
        runId: 'run_1',
        briefId: 'brf_1',
        metadata: expect.objectContaining({
          phase: 'delegation',
          matchedRules: [0],
        }),
      })
    )
  })

  it('lets an allowed provider through, leaving the account for the machine to check', async () => {
    const result = await checkDelegation('org_1', input('claude-opus-5'))
    expect(result).toEqual({ data: null, error: null })
    expect(mocks.events.emitDeliveryEvent).not.toHaveBeenCalled()
    expect(mocks.accountsRepository.findAccountByRef).not.toHaveBeenCalled()
  })

  it('leaves a route without a model to the machine', async () => {
    const result = await checkDelegation('org_1', input(null))
    expect(result).toEqual({ data: null, error: null })
    expect(mocks.aiCatalog.attributeExecutionRuntime).not.toHaveBeenCalled()
  })

  it('does nothing for a project without rules', async () => {
    mocks.policyRepository.retrieveExecutionRules.mockResolvedValue([])
    const result = await checkDelegation('org_1', input('deepseek-v4'))
    expect(result).toEqual({ data: null, error: null })
  })

  it('refuses everything when the stored rules cannot be read', async () => {
    mocks.policyRepository.retrieveExecutionRules.mockResolvedValue([
      { nonsense: true },
    ])
    const result = await checkDelegation('org_1', input('claude-opus-5'))
    expect(result.error?.code).toBe('projects/execution-policy-refused')
    expect(result.error?.message).toContain('could not be read')
  })
})

describe('checkEligibility', () => {
  beforeEach(() => {
    mocks.repository.retrieveExecution.mockResolvedValue({
      id: 'exec_1',
      runId: 'run_1',
      briefId: 'brf_1',
      assignedIssueId: 'iss_1',
    })
    mocks.repository.retrieveRun.mockResolvedValue(run)
    mocks.repository.retrieveBrief.mockResolvedValue({
      id: 'brf_1',
      scopePaths: ['apps/api/src/billing/**'],
      dataLevel: 'restricted',
    })
  })

  const accounts: Record<string, object> = {
    anthropic_private: {
      providerKey: 'anthropic',
      planId: 'plan_max',
      trainsOnInputs: null,
      zeroRetention: null,
    },
    anthropic_contributor: {
      providerKey: 'anthropic',
      planId: 'plan_contributor',
      trainsOnInputs: null,
      zeroRetention: null,
    },
    anthropic_opted_out: {
      providerKey: 'anthropic',
      planId: 'plan_contributor',
      trainsOnInputs: false,
      zeroRetention: null,
    },
    anthropic_no_plan: {
      providerKey: 'anthropic',
      planId: null,
      trainsOnInputs: null,
      zeroRetention: null,
    },
  }

  const candidates = Object.keys(accounts).map((accountRef) => ({
    key: accountRef,
    harness: 'claude',
    model: 'claude-opus-5',
    accountRef,
  }))

  it('applies the account flag over the plan default and refuses unknown treatment', async () => {
    mocks.accountsRepository.findAccountByRef.mockImplementation(
      async (_tenantId: string, ref: string) => accounts[ref] ?? null
    )
    const plans = fakePlans({ plan_max: false, plan_contributor: true })
    const result = await checkEligibility(
      'org_1',
      'exec_1',
      { candidates },
      plans
    )
    expect(result.error).toBeNull()
    const byKey = Object.fromEntries(
      result.data!.results.map((entry) => [entry.key, entry])
    )
    expect(byKey.anthropic_private?.eligible).toBe(true)
    expect(byKey.anthropic_opted_out?.eligible).toBe(true)
    expect(byKey.anthropic_contributor?.eligible).toBe(false)
    expect(byKey.anthropic_contributor?.violations[0]).toMatchObject({
      ruleIndex: 0,
      requirement: 'training-on-inputs',
      reason: billingRule.reason,
    })
    expect(byKey.anthropic_no_plan?.violations[0]?.requirement).toBe(
      'training-unknown'
    )
    expect(byKey.anthropic_private?.reviewers).toEqual([
      { ruleIndex: 0, modelFamilies: ['claude-opus*'] },
    ])
    // The plan source is only asked for accounts that state nothing themselves.
    expect(plans.plans.trainsOnInputsByDefault.mock.calls).toEqual([
      ['tnt_1', 'plan_max'],
      ['tnt_1', 'plan_contributor'],
    ])
  })

  it('records one decision per candidate the rules matched, with the rule and provider', async () => {
    mocks.accountsRepository.findAccountByRef.mockResolvedValue(
      accounts.anthropic_private
    )
    await checkEligibility(
      'org_1',
      'exec_1',
      { candidates: [candidates[0]!] },
      fakePlans({ plan_max: false })
    )
    expect(mocks.events.emitDeliveryEvent).toHaveBeenCalledWith(
      'tnt_1',
      expect.objectContaining({
        subjectType: 'execution',
        subjectId: 'exec_1',
        eventType: 'execution-policy.allowed',
        metadata: expect.objectContaining({
          candidate: 'anthropic_private',
          matchedRules: [0],
          providers: ['anthropic'],
        }),
      })
    )
  })

  it('refuses a DeepSeek candidate and records the refusal', async () => {
    mocks.accountsRepository.findAccountByRef.mockResolvedValue({
      providerKey: 'openrouter',
      planId: null,
      trainsOnInputs: false,
      zeroRetention: null,
    })
    const result = await checkEligibility(
      'org_1',
      'exec_1',
      {
        candidates: [
          {
            key: 'deepseek',
            harness: 'opencode',
            model: 'deepseek-v4',
            accountRef: 'openrouter_key',
          },
        ],
      },
      fakePlans({})
    )
    expect(result.data?.results[0]).toMatchObject({
      key: 'deepseek',
      eligible: false,
    })
    expect(
      result.data?.results[0]?.violations.map((v) => v.requirement)
    ).toContain('provider-not-allowed')
    expect(mocks.events.emitDeliveryEvent).toHaveBeenCalledWith(
      'tnt_1',
      expect.objectContaining({ eventType: 'execution-policy.refused' })
    )
  })

  it('records nothing when no rule applies', async () => {
    mocks.repository.retrieveBrief.mockResolvedValue({
      id: 'brf_1',
      scopePaths: ['docs/**'],
      dataLevel: null,
    })
    mocks.accountsRepository.findAccountByRef.mockResolvedValue(null)
    const result = await checkEligibility(
      'org_1',
      'exec_1',
      { candidates: [candidates[0]!] },
      fakePlans({})
    )
    expect(result.data?.results[0]?.eligible).toBe(true)
    expect(mocks.events.emitDeliveryEvent).not.toHaveBeenCalled()
  })

  it('reports a missing Execution', async () => {
    mocks.repository.retrieveExecution.mockResolvedValue(null)
    const result = await checkEligibility('org_1', 'exec_x', { candidates })
    expect(result.error?.code).toBe('projects/execution-not-found')
  })
})

describe('checkAcceptance', () => {
  const worker = {
    id: 'exec_worker',
    runId: 'run_1',
    briefId: 'brf_1',
    assignedIssueId: 'iss_1',
    harnessKey: 'claude',
    rawModelIdentifier: 'claude-opus-5',
    modelDeveloperOrgKey: 'anthropic',
    modelProviderKey: 'anthropic',
    gatewayProviderKey: null,
    modelFamily: 'claude-opus-5',
    parentExecutionId: 'exec_parent',
  }

  beforeEach(() => {
    mocks.repository.retrieveRun.mockResolvedValue(run)
    mocks.repository.retrieveBrief.mockResolvedValue({
      id: 'brf_1',
      dataLevel: 'restricted',
    })
    mocks.attribution.getAttribution.mockResolvedValue({
      data: { paths: [{ path: 'apps/api/src/billing/invoice.ts' }] },
      error: null,
    })
    mocks.db.prisma.executionRuntimeBinding.findUnique.mockResolvedValue({
      accountRef: 'acct_1',
    })
    mocks.accountsRepository.findAccountByRef.mockResolvedValue({
      providerKey: 'anthropic',
      planId: null,
      trainsOnInputs: false,
      zeroRetention: null,
    })
    mocks.repository.retrieveExecution.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === 'exec_worker'
          ? worker
          : id === 'exec_opus_review'
            ? {
                id,
                parentExecutionId: 'exec_parent',
                modelFamily: 'claude-opus-5',
              }
            : id === 'exec_gpt_review'
              ? { id, parentExecutionId: null, modelFamily: 'gpt' }
              : null
    )
  })

  it('does nothing for a project without rules', async () => {
    mocks.policyRepository.retrieveExecutionRules.mockResolvedValue([])
    expect(await checkAcceptance('org_1', 'exec_worker', {})).toEqual({
      data: null,
      error: null,
    })
    expect(mocks.attribution.getAttribution).not.toHaveBeenCalled()
  })

  it('does not apply a rule to a diff outside its paths', async () => {
    mocks.attribution.getAttribution.mockResolvedValue({
      data: { paths: [{ path: 'docs/readme.md' }] },
      error: null,
    })
    mocks.repository.retrieveBrief.mockResolvedValue({
      id: 'brf_1',
      dataLevel: null,
    })
    expect(await checkAcceptance('org_1', 'exec_worker', {})).toEqual({
      data: null,
      error: null,
    })
  })

  it('requires the listed reviewer when a matching rule names one', async () => {
    const result = await checkAcceptance('org_1', 'exec_worker', {})
    expect(result.error?.code).toBe(
      'projects/execution-policy-acceptance-blocked'
    )
    expect(result.error?.message).toContain('claude-opus*')
    expect(mocks.events.emitDeliveryEvent).toHaveBeenCalledWith(
      'tnt_1',
      expect.objectContaining({
        eventType: 'execution-policy.refused',
        metadata: expect.objectContaining({ phase: 'acceptance' }),
      })
    )
  })

  it('rejects a reviewer of another family', async () => {
    const result = await checkAcceptance('org_1', 'exec_worker', {
      acceptedByExecutionId: 'exec_gpt_review',
    })
    expect(result.error?.code).toBe(
      'projects/execution-policy-acceptance-blocked'
    )
  })

  it.each([
    { family: 'opus-child', ancestors: ['claude-opus'], accepted: true },
    { family: 'unrelated', ancestors: ['other'], accepted: false },
    { family: 'claude-opus-legacy', ancestors: null, accepted: true },
  ])(
    'checks reviewer family $family against the catalog',
    async ({ family, ancestors, accepted }) => {
      mocks.aiCatalog.findModelFamilyAncestors.mockResolvedValue(ancestors)
      mocks.repository.retrieveExecution.mockImplementation(
        async (_tenantId: string, id: string) =>
          id === 'exec_worker'
            ? worker
            : { id, parentExecutionId: null, modelFamily: family }
      )
      const result = await checkAcceptance('org_1', 'exec_worker', {
        acceptedByExecutionId: 'exec_reviewer',
      })
      expect(result.error === null).toBe(accepted)
      expect(mocks.aiCatalog.findModelFamilyAncestors).toHaveBeenCalledWith(family)
    }
  )

  it('accepts an independent reviewer of the listed family and records the decision', async () => {
    const result = await checkAcceptance(
      'org_1',
      'exec_worker',
      { acceptedByExecutionId: 'exec_opus_review' },
      fakePlans({})
    )
    expect(result).toEqual({ data: null, error: null })
    expect(mocks.events.emitDeliveryEvent).toHaveBeenCalledWith(
      'tnt_1',
      expect.objectContaining({
        eventType: 'execution-policy.allowed',
        metadata: expect.objectContaining({ phase: 'acceptance' }),
      })
    )
  })

  it('blocks a worker that broke a rule even though the reviewer family is fine, unless that reviewer accepts', async () => {
    mocks.repository.retrieveExecution.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === 'exec_worker'
          ? {
              ...worker,
              rawModelIdentifier: 'deepseek-v4',
              modelDeveloperOrgKey: 'deepseek',
              modelProviderKey: 'deepseek',
              gatewayProviderKey: 'openrouter',
            }
          : id === 'exec_opus_review'
            ? {
                id,
                parentExecutionId: null,
                modelFamily: 'claude-opus-5',
              }
            : null
    )
    const blocked = await checkAcceptance('org_1', 'exec_worker', {})
    expect(blocked.error?.message).toContain('deepseek')
    const reviewed = await checkAcceptance('org_1', 'exec_worker', {
      acceptedByExecutionId: 'exec_opus_review',
    })
    expect(reviewed.error).toBeNull()
  })

  it('blocks a violation outright when no reviewer is listed', async () => {
    mocks.policyRepository.retrieveExecutionRules.mockResolvedValue([
      {
        match: { paths: ['apps/api/src/billing/**'] },
        require: { harnessFamilies: ['codex'] },
        reason: 'Codex only.',
      },
    ])
    const result = await checkAcceptance('org_1', 'exec_worker', {
      acceptedByExecutionId: 'exec_opus_review',
    })
    expect(result.error?.message).toContain('Codex only.')
    expect(result.error?.message).toContain('eligible worker')
  })
})
