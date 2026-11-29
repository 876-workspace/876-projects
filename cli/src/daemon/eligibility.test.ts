import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionPolicyEligibility } from '@876/projects/contracts'
import { runEligibilityStep, type EligibilityCandidate } from './eligibility.js'
import { runPreflight } from './preflight.js'
import type { UsageStepDeps } from './usage-preflight.js'

const usageStep = vi.hoisted(() => ({ runUsageStep: vi.fn() }))
vi.mock('./usage-preflight.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./usage-preflight.js')>()),
  runUsageStep: usageStep.runUsageStep,
}))

const candidate = (
  name: string,
  harness: string,
  model: string
): EligibilityCandidate => ({
  name,
  profile: { harness, model } as EligibilityCandidate['profile'],
  accountRef: `${name}-ref`,
})

const claude = candidate('claude', 'claude', 'claude-opus-5-5')
const deepseek = candidate('deepseek', 'claude', 'claude-sonnet-5-5')

type Results = ExecutionPolicyEligibility['results']
const refused = (key: string): Results[number] => ({
  key,
  eligible: false,
  reviewers: [],
  violations: [
    {
      ruleIndex: 0,
      requirement: 'provider-not-allowed',
      detail:
        'provider deepseek is not allowed; only anthropic, openai may work here',
      reason: 'Restricted billing code stays with Anthropic and OpenAI.',
    },
  ],
})
const allowed = (key: string): Results[number] => ({
  key,
  eligible: true,
  violations: [],
  reviewers: [],
})

describe('runEligibilityStep', () => {
  it('keeps the allowed candidates in order', async () => {
    const result = await runEligibilityStep([deepseek, claude], async () => [
      refused('deepseek'),
      allowed('claude'),
    ])
    expect(result).toEqual({ ok: true, eligible: [claude] })
  })

  it('names the rule and reason when every candidate is refused, never a quota', async () => {
    const result = await runEligibilityStep([deepseek], async () => [
      refused('deepseek'),
    ])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toContain(
      'Profile deepseek may not work on this Brief'
    )
    expect(result.message).toContain('Execution rule 1')
    expect(result.message).toContain(
      'Restricted billing code stays with Anthropic and OpenAI.'
    )
    expect(result.message).not.toMatch(/quota/i)
  })

  it('treats a candidate the answer leaves out as refused', async () => {
    const result = await runEligibilityStep([claude], async () => [])
    expect(result.ok).toBe(false)
  })

  it('refuses when the rules cannot be checked, so nothing launches unchecked', async () => {
    const result = await runEligibilityStep([claude], async () => {
      throw new Error('connection refused')
    })
    expect(result).toMatchObject({
      ok: false,
      details: { reason: 'unavailable' },
    })
    if (!result.ok) expect(result.message).toContain('connection refused')
  })
})

describe('runPreflight eligibility step', () => {
  const usageDeps = {} as UsageStepDeps
  const options = {
    cwd: '/work',
    probes: {
      checkWorkspace: () => ({
        exists: true,
        hasPackageJson: false,
        hasNodeModules: false,
      }),
      probeVersion: async () => '1.0.0',
      probeMcp: async () => null,
    },
    skipMcp: true,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    usageStep.runUsageStep.mockImplementation(
      async ({ candidates }: { candidates: EligibilityCandidate[] }) => ({
        chosen: candidates[0],
        warning: null,
      })
    )
  })

  it('refuses a DeepSeek route with the code and rule, before reading any quota', async () => {
    const result = await runPreflight({
      ...options,
      profile: deepseek.profile,
      profileName: 'deepseek',
      eligibility: {
        candidates: [deepseek],
        check: async () => [refused('deepseek')],
      },
      usage: { candidates: [deepseek], deps: usageDeps },
    })
    expect(result).toMatchObject({ ok: false, code: 'policy-refused' })
    expect(result.message).toContain('Restricted billing code')
    expect(usageStep.runUsageStep).not.toHaveBeenCalled()
  })

  it('hands only the allowed candidates to the usage step', async () => {
    const result = await runPreflight({
      ...options,
      profile: deepseek.profile,
      profileName: 'deepseek',
      eligibility: {
        candidates: [deepseek, claude],
        check: async () => [refused('deepseek'), allowed('claude')],
      },
      usage: { candidates: [deepseek, claude], deps: usageDeps },
    })
    expect(result).toMatchObject({ ok: true })
    expect(usageStep.runUsageStep).toHaveBeenCalledWith(
      expect.objectContaining({ candidates: [expect.objectContaining(claude)] }),
      usageDeps
    )
    expect(result.chosen).toMatchObject({ name: 'claude' })
  })

  it('moves a refused requested profile to the first allowed one when there is no usage step', async () => {
    const result = await runPreflight({
      ...options,
      profile: deepseek.profile,
      profileName: 'deepseek',
      eligibility: {
        candidates: [deepseek, claude],
        check: async () => [refused('deepseek'), allowed('claude')],
      },
    })
    expect(result).toMatchObject({ ok: true })
    expect(result.chosen).toMatchObject({ name: 'claude' })
  })

  it('does nothing extra when no eligibility step is given', async () => {
    const result = await runPreflight({
      ...options,
      profile: claude.profile,
      profileName: 'claude',
    })
    expect(result).toMatchObject({ ok: true })
    expect(result.chosen).toBeUndefined()
  })
})
