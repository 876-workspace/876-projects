import { describe, expect, it, vi } from 'vitest'
import { agentRoutingPolicySchema } from './agent-configuration.js'
import { createProjectsClient } from './client.js'
import {
  buildRouteHealthScopeKey,
  sanitizeRouteHealthDetail,
  upsertRouteHealthInputSchema,
} from './route-health.js'
import { testCredential } from './test-credential.js'

describe('route health scope key and sanitization', () => {
  it('builds scopeKey in "<harnessKey>|<accountRef or *>|<model or *>" format', () => {
    expect(
      buildRouteHealthScopeKey({
        harnessKey: 'agy',
        accountRef: null,
        model: 'claude-sonnet-4-6',
      })
    ).toBe('agy|*|claude-sonnet-4-6')

    expect(
      buildRouteHealthScopeKey({
        harnessKey: 'claude-code',
        accountRef: 'acct_hash_2',
        model: '*',
      })
    ).toBe('claude-code|acct_hash_2|*')
  })

  it('redacts secrets and truncates route health detail to 300 characters', () => {
    const redacted = sanitizeRouteHealthDetail(
      '429 quota reached with Bearer secret_token_1234567890 and api_key=mysecretkey123'
    )
    expect(redacted).toContain('[redacted]')
    expect(redacted).not.toContain('secret_token_1234567890')
    expect(redacted).not.toContain('mysecretkey123')

    const longText = 'quota reached '.repeat(40)
    const truncated = sanitizeRouteHealthDetail(longText)
    expect(truncated).not.toBeNull()
    expect(truncated!.length).toBeLessThanOrEqual(300)
  })

  it('validates upsertRouteHealthInputSchema with accountRef', () => {
    expect(
      upsertRouteHealthInputSchema.safeParse({
        harnessKey: 'agy',
        model: 'claude-sonnet-4-6',
        status: 'suspended',
      }).success
    ).toBe(false)

    expect(
      upsertRouteHealthInputSchema.safeParse({
        harnessKey: 'agy',
        accountRef: 'bad|ref',
        model: 'claude-sonnet-4-6',
        status: 'healthy',
      }).success
    ).toBe(false)

    expect(
      upsertRouteHealthInputSchema.safeParse({
        harnessKey: 'agy',
        accountRef: 'a'.repeat(64),
        model: 'claude-sonnet-4-6',
        status: 'suspended',
        reason: 'quota',
        resetAt: 1762641300,
      }).success
    ).toBe(true)

    expect(
      upsertRouteHealthInputSchema.safeParse({
        harnessKey: 'agy',
        model: 'claude-sonnet-4-6',
        status: 'healthy',
      }).success
    ).toBe(true)
  })
})

describe('agentRoutingPolicySchema routesByRole', () => {
  it('defaults routesByRole to {} and enforces max 20 routes per role', () => {
    expect(agentRoutingPolicySchema.parse({})).toEqual({
      harnessOrder: [],
      modelsByHarness: {},
      routesByRole: {},
    })

    const withRoutes = agentRoutingPolicySchema.parse({
      harnessOrder: ['agy', 'claude-code'],
      modelsByHarness: { agy: 'claude-sonnet-4-6' },
      routesByRole: {
        implementer: [
          { model: 'gpt-6.2-sol', effort: 'medium', harness: 'codex' },
          { model: 'gemini-4-neon', effort: 'high' },
          { model: 'claude-sonnet-5-5' },
        ],
        researcher: [{ model: 'gemini-4-hydrogen' }],
      },
    })
    expect(withRoutes.routesByRole).toEqual({
      implementer: [
        { model: 'gpt-6.2-sol', effort: 'medium', harness: 'codex' },
        { model: 'gemini-4-neon', effort: 'high' },
        { model: 'claude-sonnet-5-5' },
      ],
      researcher: [{ model: 'gemini-4-hydrogen' }],
    })

    const tooManyRoutes = Array.from({ length: 21 }, (_, idx) => ({
      model: `m_${idx}`,
    }))
    expect(
      agentRoutingPolicySchema.safeParse({
        routesByRole: { implementer: tooManyRoutes },
      }).success
    ).toBe(false)
  })

  it('rejects the removed profilesByRole field and unknown route fields', () => {
    expect(
      agentRoutingPolicySchema.safeParse({
        profilesByRole: { implementer: ['codex-sol'] },
      }).success
    ).toBe(false)
    expect(
      agentRoutingPolicySchema.safeParse({
        routesByRole: { implementer: [{ model: 'm', profile: 'p' }] },
      }).success
    ).toBe(false)
  })
})

describe('client.delivery.routeHealth', () => {
  it('writes route health and reads suspensions through the fleet', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const record = {
      id: 'arth_1',
      tenantId: 'tnt_1',
      scopeKey: 'agy|*|claude-sonnet-4-6',
      harnessKey: 'agy',
      accountRef: null,
      model: 'claude-sonnet-4-6',
      bucket: null,
      status: 'suspended',
      reason: 'quota',
      resetAt: 1762641300,
      detail: 'Individual quota reached',
      observedAt: 1762637700,
      observedByExecutionId: 'agex_1',
      createdAt: 1762637700,
      updatedAt: 1762637700,
    }
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: record, error: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    )
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            object: 'fleet',
            machines: [],
            accounts: [],
            protectedRules: [],
            suspendedRoutes: [record],
          },
          error: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )

    const client = createProjectsClient({
      baseUrl: 'https://projects.example.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    const upserted = await client.delivery.routeHealth.upsert('org_1', {
      harnessKey: 'agy',
      model: 'claude-sonnet-4-6',
      status: 'suspended',
      reason: 'quota',
      resetAt: 1762641300,
      detail: 'Individual quota reached',
      observedByExecutionId: 'agex_1',
    })
    expect(upserted.error).toBeNull()
    expect(upserted.data?.scopeKey).toBe('agy|*|claude-sonnet-4-6')

    const listed = await client.delivery.fleet.retrieve('org_1')
    expect(listed.error).toBeNull()
    expect(listed.data?.suspendedRoutes).toHaveLength(1)

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://projects.example.test/v1/organizations/org_1/delivery/route-health',
      expect.objectContaining({ method: 'POST' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://projects.example.test/v1/organizations/org_1/delivery/fleet',
      expect.objectContaining({ method: 'GET' })
    )
  })
})
