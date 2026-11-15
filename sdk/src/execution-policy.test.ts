import { describe, expect, it, vi } from 'vitest'
import {
  briefSchema,
  createDelegationInputSchema,
  createProjectsClient,
  dataLevelSchema,
  developmentTrackingPolicySchema,
  executionPolicyEligibilitySchema,
  executionRulesSchema,
  updateAccountInputSchema,
  upsertAccountInputSchema,
} from './index.js'
import {
  executionRulesSchema as contractRulesSchema,
  dataLevelSchema as contractLevelSchema,
} from './contracts.js'
import { testCredential } from './test-credential.js'

const json = (data: unknown) =>
  new Response(JSON.stringify({ data, error: null }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })

const client = (fetchMock: typeof fetch) =>
  createProjectsClient({
    baseUrl: 'https://projects.example.test',
    credential: testCredential().credential,
    fetch: fetchMock,
  })

describe('execution policy contracts', () => {
  it('exposes the same schemas from the index and contracts entrypoints', () => {
    expect(contractRulesSchema).toBe(executionRulesSchema)
    expect(contractLevelSchema).toBe(dataLevelSchema)
  })

  it('orders four data levels', () => {
    expect(dataLevelSchema.options).toEqual([
      'public',
      'internal',
      'confidential',
      'restricted',
    ])
  })

  it('defaults a policy to no rules and keeps rules in order', () => {
    const base = {
      object: 'projects.development-tracking-policy',
      id: 'pol_1',
      tenantId: 't',
      projectId: 'p',
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      nativeTaskSync: false,
      briefPolicy: 'delegated-only',
      reportPolicy: 'all-executions',
      verificationPolicy: 'recommended',
      docsImpactPolicy: 'required',
      childResultVisibility: 'summary',
      repositoryBootstrapPolicy: 'link-if-known',
      transcriptCapture: 'off',
      traceCapture: 'off',
      liveCapture: 'tool-metadata',
      captureMainAgent: true,
      captureSubagents: true,
      transcriptRetentionDays: 30,
      traceRetentionDays: 30,
      captureToolPayloads: false,
      createdAt: 1,
      updatedAt: 1,
    }
    expect(developmentTrackingPolicySchema.parse(base).executionRules).toEqual(
      []
    )
    const rules = [
      { match: {}, require: { harnessFamilies: ['claude'] }, reason: 'a' },
      { match: {}, require: { harnessFamilies: ['codex'] }, reason: 'b' },
    ]
    expect(
      developmentTrackingPolicySchema
        .parse({ ...base, executionRules: rules })
        .executionRules.map((rule) => rule.reason)
    ).toEqual(['a', 'b'])
  })

  it('carries a Brief data level and accepts one on a delegation', () => {
    expect(
      createDelegationInputSchema.safeParse({
        parentExecutionId: 'e',
        task: 't',
        dataLevel: 'restricted',
      }).success
    ).toBe(true)
    expect(
      createDelegationInputSchema.safeParse({
        parentExecutionId: 'e',
        task: 't',
        dataLevel: 'secret',
      }).success
    ).toBe(false)
    expect(briefSchema.shape.dataLevel.parse(undefined)).toBeNull()
  })

  it('lets only an account update, not an upsert, state data treatment', () => {
    expect(
      updateAccountInputSchema.safeParse({
        trainsOnInputs: false,
        zeroRetention: null,
        actorUserId: 'user_1',
      }).success
    ).toBe(true)
    expect(
      updateAccountInputSchema.safeParse({ actorUserId: 'user_1' }).success
    ).toBe(false)
    expect(
      upsertAccountInputSchema.safeParse({
        accountRef: 'a',
        providerKey: 'anthropic',
        label: 'l',
        kind: 'subscription',
        trainsOnInputs: false,
      }).success
    ).toBe(false)
  })
})

describe('execution policy client methods', () => {
  it('posts candidates to the Execution and parses the answer', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      json(
        executionPolicyEligibilitySchema.parse({
          object: 'projects.execution-policy-eligibility',
          executionId: 'exec_1',
          results: [
            {
              key: 'opus',
              eligible: false,
              violations: [
                {
                  ruleIndex: 0,
                  requirement: 'provider-not-allowed',
                  reason: 'r',
                  detail: 'd',
                },
              ],
              reviewers: [],
            },
          ],
        })
      )
    )
    const result = await client(
      fetchMock
    ).delivery.executions.policyEligibility('org_1', 'exec_1', {
      candidates: [{ key: 'opus', harness: 'claude', model: 'claude-opus-5' }],
    })
    expect(result.data?.results[0]?.eligible).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://projects.example.test/v1/organizations/org_1/delivery/executions/exec_1/policy-eligibility',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          candidates: [
            { key: 'opus', harness: 'claude', model: 'claude-opus-5' },
          ],
        }),
      })
    )
  })

  it('sends the accepting reviewer with an acceptance', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(json({}))
    await client(fetchMock).delivery.executions.accept('org_1', 'exec_1', {
      acceptedByExecutionId: 'exec_review',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://projects.example.test/v1/organizations/org_1/delivery/executions/exec_1/accept',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ acceptedByExecutionId: 'exec_review' }),
      })
    )
  })
})
