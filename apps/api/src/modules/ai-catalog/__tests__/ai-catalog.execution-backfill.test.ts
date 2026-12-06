import { describe, expect, it, vi } from 'vitest'
vi.mock('../ai-catalog.transaction-repository.js', () => ({ db: vi.fn() }))
import { db } from '../ai-catalog.transaction-repository.js'
import {
  backfillCatalogExecutions,
  matchExecutionModel,
} from '../ai-catalog.execution-backfill.js'

const model = (key: string, name: string, aliases: string[] = []) => ({
  key,
  name,
  aliases,
  familyKey: null,
  developerOrgKey: null,
  providerKey: 'provider',
})
const models = [
  model('claude-sonnet-5-5', 'Claude Sonnet 5.5', ['sonnet']),
  model('gemini-4-neon', 'Gemini 4 Neon'),
  model('deepseek-v4.1-flash-free', 'DeepSeek V4.1 Flash Free'),
  model('muse-2', 'Muse 2'),
]
const context = { tenantId: 'tenant', harnessKey: null, routeKey: null }

describe('execution catalogue matching', () => {
  it.each([
    ['claude-sonnet-5-5-medium', 'claude-sonnet-5-5', 'medium'],
    ['Gemini 4 Neon (XHigh)', 'gemini-4-neon', 'xhigh'],
    ['opencode/deepseek-v4.1-flash-free', 'deepseek-v4.1-flash-free', null],
    ['muse-2-high', 'muse-2', 'high'],
    ['sonnet', 'claude-sonnet-5-5', null],
  ])('matches %s', (raw, key, effort) => {
    const result = matchExecutionModel(raw, models, [], [], context)
    expect(result?.model.key).toBe(key)
    expect(result?.effort).toBe(effort)
  })
  it('does not guess ambiguous or partial names', () => {
    expect(matchExecutionModel('muse', models, [], [], context)).toBeNull()
    expect(
      matchExecutionModel(
        'shared',
        models,
        [],
        [
          { externalId: 'shared', entityKey: 'muse-2' },
          { externalId: 'shared', entityKey: 'gemini-4-neon' },
        ],
        context
      )
    ).toBeNull()
  })
})

it('pages executions, preserves existing effort and records unresolved identifiers idempotently', async () => {
  const row = (
    id: string,
    rawModelIdentifier: string,
    reasoningEffort: string | null = null
  ) => ({
    id,
    tenantId: 'tenant',
    harnessKey: null,
    routeKey: null,
    rawModelIdentifier,
    modelKey: null,
    reasoningEffort,
    reasoningCanonical: null,
  })
  const first = Array.from({ length: 200 }, (_, i) =>
    row(String(i).padStart(3, '0'), 'muse-2-high', 'low')
  )
  const findMany = vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce([row('200', 'unknown')])
  const updateMany = vi.fn().mockResolvedValue({ count: 1 })
  const upsert = vi.fn().mockResolvedValue({})
  vi.mocked(db).mockReturnValue({
    aiModel: { findMany: vi.fn().mockResolvedValue(models) },
    aiModelAlias: { findMany: vi.fn().mockResolvedValue([]) },
    aiCatalogExternalRef: { findMany: vi.fn().mockResolvedValue([]) },
    execution: { findMany, updateMany },
    aiModelObservation: { upsert },
  } as never)
  const result = await backfillCatalogExecutions()
  expect(result).toEqual({
    examined: 201,
    updated: 200,
    unresolved: [{ identifier: 'unknown', count: 1 }],
  })
  expect(findMany.mock.calls[1][0].where.id).toEqual({ gt: '199' })
  expect(updateMany.mock.calls[0][0].data).not.toHaveProperty('reasoningEffort')
  expect(updateMany.mock.calls[0][0].where.canonicalModelKey).toBeNull()
  expect(upsert.mock.calls[0][0].update).toEqual({})
})
