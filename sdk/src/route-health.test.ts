import { describe, expect, it } from 'vitest'
import { agentRoutingPolicySchema } from './agent-configuration.js'
import {
  sanitizeRouteHealthDetail,
  upsertRouteHealthInputSchema,
} from './route-health.js'

describe('route health scope key and sanitization', () => {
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
