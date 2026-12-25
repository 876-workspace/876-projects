import { describe, expect, it } from 'vitest'
import { issueHandoffKey } from '../work-handoffs.key.js'
import type { WorkHandoffRow } from '../work-handoffs.repository.js'
import { serializeWorkHandoff } from '../work-handoffs.serializers.js'

const NOW = 1_800_000_000
const issued = issueHandoffKey(BigInt(NOW), 7)

function row(change: Partial<WorkHandoffRow> = {}): WorkHandoffRow {
  return {
    id: 'who_1',
    tenantId: 'tenant',
    projectId: 'project',
    planId: null,
    title: 'Cloud work',
    harnessKey: 'codex-cloud',
    model: 'example-model',
    status: 'open',
    closeReason: null,
    ...issued.columns,
    createdByUserId: null,
    createdByExecutionId: null,
    lastContactAt: null,
    rateWindowAt: null,
    rateCount: 0,
    closedAt: null,
    createdAt: BigInt(NOW),
    updatedAt: BigInt(NOW),
    project: { key: 'PRJ' },
    items: [],
    ...change,
  }
}

describe('serializeWorkHandoff', () => {
  it('holds neither the key nor its hash', () => {
    const text = JSON.stringify(serializeWorkHandoff(row(), NOW))

    expect(text).toContain('"harnessName":"Codex cloud"')
    expect(text).not.toContain(issued.key)
    expect(text).not.toContain(issued.columns.keyHash)
  })

  it.each([
    ['active one second before it expires', 7 * 86_400 - 1, null, 'active'],
    ['expired at its expiry second', 7 * 86_400, null, 'expired'],
    ['revoked', 0, BigInt(NOW), 'revoked'],
    ['revoked even after it expired', 8 * 86_400, BigInt(NOW), 'revoked'],
  ])('reads the key as %s', (_name, later, keyRevokedAt, state) => {
    const handoff = serializeWorkHandoff(row({ keyRevokedAt }), NOW + later)

    expect(handoff.key).toEqual({
      lastFour: issued.columns.keyLastFour,
      expiresAt: NOW + 7 * 86_400,
      state,
    })
  })

  it('has a null key when none was issued', () => {
    const none = {
      keyHash: null,
      keyLastFour: null,
      keyExpiresAt: null,
    }

    expect(serializeWorkHandoff(row(none), NOW).key).toBeNull()
  })
})
