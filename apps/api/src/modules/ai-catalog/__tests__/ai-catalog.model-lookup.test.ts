import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findModelFirst, findAliasUnique } = vi.hoisted(() => ({
  findModelFirst: vi.fn(),
  findAliasUnique: vi.fn(),
}))

vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => ({
    aiModel: { findFirst: findModelFirst, findMany: async () => [] },
    aiModelAlias: { findUnique: findAliasUnique, findMany: async () => [] },
  }),
  withCatalogTransaction: vi.fn(),
}))

import { findModel } from '../ai-catalog.repository.js'

const canonicalModel = {
  id: 'aimod_sonnet',
  key: 'claude-sonnet-5-5',
  name: 'Claude Sonnet 5.5',
  providerKey: 'anthropic',
  aliases: ['sonnet-5.5'],
}

beforeEach(() => {
  findModelFirst.mockReset()
  findAliasUnique.mockReset()
  findModelFirst.mockResolvedValue(null)
  findAliasUnique.mockResolvedValue(null)
})

describe('findModel lookup resolution', () => {
  it('resolves aliases and harness-prefixed identifiers to the canonical model and returns null when unmatched', async () => {
    findModelFirst.mockImplementation(
      async ({
        where,
      }: {
        where: { key?: string; aliases?: { has: string } }
      }) => {
        if (where.key === 'claude-sonnet-5-5') return canonicalModel
        if (where.aliases?.has === 'sonnet-5.5') return canonicalModel
        return null
      }
    )
    findAliasUnique.mockImplementation(
      async ({
        where,
      }: {
        where: {
          scope_tenantIdentity_harnessIdentity_routeIdentity_alias: {
            scope: string
            alias: string
          }
        }
      }) => {
        const id =
          where.scope_tenantIdentity_harnessIdentity_routeIdentity_alias
        if (id.scope === 'global' && id.alias === 'claude-sonnet-latest') {
          return { modelKey: 'claude-sonnet-5-5' }
        }
        return null
      }
    )

    expect(
      await findModel('opencode/claude-sonnet-5-5', { tenantId: 'tnt_1' })
    ).toEqual(canonicalModel)
    expect(
      await findModel('claude-sonnet-latest', { tenantId: 'tnt_1' })
    ).toEqual(canonicalModel)
    expect(
      await findModel('opencode/sonnet-5.5', { tenantId: 'tnt_1' })
    ).toEqual(canonicalModel)
    expect(
      await findModel('opencode/deepseek-v4.1-flash-free', {
        tenantId: 'tnt_1',
      })
    ).toBeNull()
  })
})
