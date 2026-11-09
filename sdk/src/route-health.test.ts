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
  it('builds scopeKey in "<harnessKey>|<account or *>|<model or *>" format', () => {
    expect(
      buildRouteHealthScopeKey({
        harnessKey: 'agy',
        account: null,
        model: 'claude-sonnet-4-6',
      })
    ).toBe('agy|*|claude-sonnet-4-6')

    expect(
      buildRouteHealthScopeKey({
        harnessKey: 'claude-code',
        account: 'claude2',
        model: '*',
      })
    ).toBe('claude-code|claude2|*')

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

  it('validates upsertRouteHealthInputSchema', () => {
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

describe('agentRoutingPolicySchema profilesByRole', () => {
  it('defaults profilesByRole to {} and enforces max 20 profile names per role', () => {
    expect(agentRoutingPolicySchema.parse({})).toEqual({
      harnessOrder: [],
      modelsByHarness: {},
      profilesByRole: {},
    })

    const withProfiles = agentRoutingPolicySchema.parse({
      harnessOrder: ['agy', 'claude-code'],
      modelsByHarness: { agy: 'claude-sonnet-4-6' },
      profilesByRole: {
        implementer: ['agy-sonnet', 'agy-argon', 'claude2'],
        researcher: ['agy-flash'],
      },
    })
    expect(withProfiles.profilesByRole).toEqual({
      implementer: ['agy-sonnet', 'agy-argon', 'claude2'],
      researcher: ['agy-flash'],
    })

    const tooManyProfiles = Array.from({ length: 21 }, (_, idx) => `p_${idx}`)
    expect(
      agentRoutingPolicySchema.safeParse({
        profilesByRole: {
          implementer: tooManyProfiles,
        },
      }).success
    ).toBe(false)
  })
})

describe('client.delivery.routeHealth', () => {
  it('calls POST /delivery/route-health and GET /delivery/route-health?active=1', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const record = {
      id: 'arth_1',
      tenantId: 'tnt_1',
      scopeKey: 'agy|*|claude-sonnet-4-6',
      harnessKey: 'agy',
      account: null,
      model: 'claude-sonnet-4-6',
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
            object: 'list',
            data: [record],
            has_more: false,
            total_count: 1,
            url: '/v1/organizations/org_1/delivery/route-health',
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

    const listed = await client.delivery.routeHealth.list('org_1', {
      active: true,
      harness: 'agy',
    })
    expect(listed.error).toBeNull()
    expect(listed.data?.data).toHaveLength(1)

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://projects.example.test/v1/organizations/org_1/delivery/route-health',
      expect.objectContaining({ method: 'POST' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://projects.example.test/v1/organizations/org_1/delivery/route-health?active=1&harness=agy',
      expect.objectContaining({ method: 'GET' })
    )
  })
})
