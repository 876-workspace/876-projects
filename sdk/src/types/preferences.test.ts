import { describe, expect, it } from 'vitest'
import {
  PREFERENCE_SCOPE_RANK,
  preferenceAuditSchema,
  preferenceScopeTypeSchema,
  preferenceWriteInputSchema,
} from './preferences.js'

describe('preference types', () => {
  it('accepts user and rejects system in preferenceScopeTypeSchema', () => {
    expect(preferenceScopeTypeSchema.parse('user')).toBe('user')
    expect(() => preferenceScopeTypeSchema.parse('system')).toThrow()
  })

  it('ranks user scope higher than project in PREFERENCE_SCOPE_RANK', () => {
    expect(PREFERENCE_SCOPE_RANK.user).toBeGreaterThan(
      PREFERENCE_SCOPE_RANK.project
    )
  })

  it('validates expectedRevision in preferenceWriteInputSchema', () => {
    const input = {
      scopeType: 'user' as const,
      scopeId: 'u1',
      value: 1,
      expectedRevision: 0,
    }
    expect(preferenceWriteInputSchema.parse(input)).toMatchObject(input)
    expect(() =>
      preferenceWriteInputSchema.parse({
        scopeType: 'user',
        scopeId: 'u1',
        value: 1,
        expectedRevision: -1,
      })
    ).toThrow()
  })

  it('parses full set row and rejects action update in preferenceAuditSchema', () => {
    const fullSetRow = {
      id: 'pa_123',
      organizationId: 'org_123',
      key: 'ai.review.enabled',
      scopeType: 'user' as const,
      scopeId: 'usr_123',
      action: 'set' as const,
      previousValue: null,
      value: true,
      locked: false,
      revision: 1,
      actorUserId: 'usr_123',
      actorAppId: null,
      createdAt: 1731153600,
    }
    expect(preferenceAuditSchema.parse(fullSetRow)).toEqual(fullSetRow)
    expect(() =>
      preferenceAuditSchema.parse({
        ...fullSetRow,
        action: 'update',
      })
    ).toThrow()
  })
})
