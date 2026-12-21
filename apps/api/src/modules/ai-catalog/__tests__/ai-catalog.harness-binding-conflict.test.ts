import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    aiHarnessModel: { findUnique: vi.fn(), upsert: vi.fn() },
    aiModelAlias: { findUnique: vi.fn(), upsert: vi.fn() },
    aiCatalogSource: { findUnique: vi.fn() },
  },
}))
vi.mock('../../../db/index.js', () => ({ prisma }))

import {
  upsertHarnessModelBinding,
  upsertModelAliasRecord,
} from '../ai-catalog.repository.js'

const PRIORITIES: Record<string, number> = {
  seed: 500,
  anthropic: 800,
  manual: 1000,
}

function binding(sourceKey: string, modelKey: string) {
  return {
    id: 'aihm_new',
    harnessKey: 'junie',
    modelKey,
    routeKey: 'native',
    rawModelIdentifier: 'fable',
    displayName: 'Fable',
    status: 'active',
    optionDescriptors: [],
    sourceKey,
    lastVerifiedAt: 1n,
    updatedAt: 2n,
    createdAt: 2n,
  }
}

function stored(sourceKey: string, modelKey: string) {
  return {
    ...binding(sourceKey, modelKey),
    id: 'aihm_old',
    routeIdentity: 'native',
    impliedOptions: {},
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  prisma.aiCatalogSource.findUnique.mockImplementation(
    async ({ where }: { where: { key: string } }) => ({
      key: where.key,
      priority: PRIORITIES[where.key],
    })
  )
  prisma.aiHarnessModel.upsert.mockImplementation(
    async ({ update, create }: { update: object; create: object }) => ({
      ...stored('seed', 'x'),
      ...create,
      ...update,
    })
  )
})

describe('harness model binding conflicts', () => {
  it('names the harness, raw identifier and both model keys when a higher source owns the row', async () => {
    prisma.aiHarnessModel.findUnique.mockResolvedValue(
      stored('manual', 'claude-fable-5-2')
    )
    await expect(
      upsertHarnessModelBinding(binding('seed', 'claude-fable-5-1'))
    ).rejects.toThrow(
      'Conflicting harness model identity: harness junie, route native, raw model identifier fable is bound to claude-fable-5-2, not claude-fable-5-1'
    )
    expect(prisma.aiHarnessModel.upsert).not.toHaveBeenCalled()
  })

  it('lets the seed repoint a binding it stored earlier', async () => {
    prisma.aiHarnessModel.findUnique.mockResolvedValue(
      stored('seed', 'claude-fable-5-2')
    )
    const row = await upsertHarnessModelBinding(
      binding('seed', 'claude-fable-5-1')
    )
    expect(row.modelKey).toBe('claude-fable-5-1')
    expect(prisma.aiHarnessModel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ modelKey: 'claude-fable-5-1' }),
      })
    )
  })

  it('does not let a non-seed source repoint a stored binding', async () => {
    prisma.aiHarnessModel.findUnique.mockResolvedValue(
      stored('seed', 'claude-fable-5-2')
    )
    await expect(
      upsertHarnessModelBinding(binding('anthropic', 'claude-fable-5-1'))
    ).rejects.toThrow('Conflicting harness model identity')
  })
})

describe('harness alias conflicts', () => {
  const alias = (scope: string, sourceKey: string, modelKey: string) => ({
    id: 'alias_new',
    modelKey,
    alias: 'fable',
    scope,
    harnessKey: scope === 'harness' ? 'junie' : null,
    routeKey: scope === 'harness' ? 'native' : null,
    sourceKey,
    createdAt: 2n,
    lastSeenAt: 2n,
  })
  const existing = (sourceKey: string, modelKey: string) => ({
    ...alias('harness', sourceKey, modelKey),
    id: 'alias_old',
  })
  beforeEach(() => {
    prisma.aiModelAlias.upsert.mockImplementation(
      async ({ update, create }: { update: object; create: object }) => ({
        ...create,
        ...update,
      })
    )
  })

  it('repoints a harness alias the seed stored earlier', async () => {
    prisma.aiModelAlias.findUnique.mockResolvedValue(
      existing('seed', 'claude-fable-5-2')
    )
    const row = await upsertModelAliasRecord(
      alias('harness', 'seed', 'claude-fable-5-1')
    )
    expect(row.modelKey).toBe('claude-fable-5-1')
  })

  it('names the alias and both targets when a higher source owns it', async () => {
    prisma.aiModelAlias.findUnique.mockResolvedValue(
      existing('manual', 'claude-fable-5-2')
    )
    await expect(
      upsertModelAliasRecord(alias('harness', 'seed', 'claude-fable-5-1'))
    ).rejects.toThrow(
      'Conflicting catalogue alias target: harness alias fable (harness junie, route native) points to claude-fable-5-2, not claude-fable-5-1'
    )
  })

  it('keeps a tenant alias target fixed', async () => {
    prisma.aiModelAlias.findUnique.mockResolvedValue({
      ...existing('seed', 'claude-fable-5-2'),
      scope: 'tenant',
    })
    await expect(
      upsertModelAliasRecord({
        ...alias('tenant', 'seed', 'claude-fable-5-1'),
        tenantId: 'tenant_1',
      })
    ).rejects.toThrow('Conflicting catalogue alias target')
  })
})
