import { describe, expect, it } from 'vitest'

import { catalogSeed, seedCatalog, type CatalogSeedStore } from '../catalog/seed.js'

describe('catalog seed', () => {
  it('inserts tenant-specific defaults once without overwriting edits or persisting money', async () => {
    const offerings = new Map<string, Record<string, unknown>>()
    const capabilities = new Map<string, Record<string, unknown>>()
    const delegate = (rows: Map<string, Record<string, unknown>>) => ({
      async upsert({ where, create }: { where: { id: string }; create: Record<string, unknown> & { id: string; tenantId: string }; update: Record<string, never> }) {
        if (!rows.has(where.id)) rows.set(where.id, create)
      },
    })
    const starters = new Map<string, Record<string, unknown>>()
    const store: CatalogSeedStore = {
      offering: delegate(offerings),
      capability: delegate(capabilities),
      capabilityStarter: delegate(starters),
    }
    await seedCatalog(store, 'tenant-a')
    const first = [...offerings.values()][0]!
    first.name = 'Edited by staff'
    await seedCatalog(store, 'tenant-a')
    expect(offerings.size).toBe(catalogSeed.length)
    expect(first.name).toBe('Edited by staff')
    await seedCatalog(store, 'tenant-b')
    expect(offerings.size).toBe(catalogSeed.length * 2)
    expect(new Set([...offerings.values()].map((row) => row.tenantId))).toEqual(new Set(['tenant-a', 'tenant-b']))
    for (const row of [...offerings.values(), ...capabilities.values()]) {
      expect(Object.keys(row).some((key) => /amount|price|currency/i.test(key))).toBe(false)
    }
    expect([...capabilities.values()].filter((row) => row.tenantId === 'tenant-a' && row.kind === 'integration')).toHaveLength(1)
  })
})
