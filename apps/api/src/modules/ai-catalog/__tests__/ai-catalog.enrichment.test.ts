import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  discover: vi.fn(),
}))
vi.mock('../ai-catalog.repository.js', () => ({
  listReconciliationCandidates: mocks.list,
  saveObservationEnrichment: mocks.save,
}))
vi.mock('../ai-catalog.discovery.js', () => ({
  createModelDiscovery: () => mocks.discover,
}))
import { enrichModelObservations } from '../ai-catalog.enrichment.js'
import { serializeAiModelObservation } from '../ai-catalog.serializers.js'

const observation = {
  id: 'observation',
  tenantId: 'tenant',
  rawModelIdentifier: 'private/new',
  normalizedIdentifier: 'private/new',
  harnessKey: 'new-harness',
  routeKey: null,
  reportedProviderKey: 'acme',
  firstSeenAt: 1n,
  lastSeenAt: 2n,
  createdAt: 1n,
  updatedAt: 2n,
  occurrenceCount: 1,
  resolvedModelKey: null,
  resolutionStatus: 'unresolved',
  metadata: { retained: true },
}
const candidate = {
  source: 'models.dev',
  sourceModelId: 'private/new',
  name: 'New',
  servingProviderKey: 'acme',
  revision: null,
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.save.mockResolvedValue({ count: 1 })
})

it('stores enrichment without changing resolution or raw identity and exposes it through observation reads', async () => {
  mocks.list.mockResolvedValue([observation])
  mocks.discover.mockResolvedValue({ candidates: [candidate], failures: [] })
  expect(await enrichModelObservations(1)).toMatchObject({
    enriched: 1,
    examined: 1,
    nextCursor: observation.id,
  })
  const input = mocks.save.mock.calls[0]![0]
  expect(input).toMatchObject({
    id: observation.id,
    updatedAt: 2n,
    metadata: { retained: true },
  })
  expect(
    serializeAiModelObservation({
      ...observation,
      metadata: { ...observation.metadata, enrichment: input.enrichment },
    })
  ).toMatchObject({
    rawModelIdentifier: 'private/new',
    resolvedModelKey: null,
    resolutionStatus: 'unresolved',
    enrichment: { candidates: [candidate] },
  })
})

it('preserves source failures and avoids claiming success when review wins a race', async () => {
  mocks.list.mockResolvedValue([observation])
  mocks.discover.mockResolvedValue({ candidates: [], failures: ['models.dev'] })
  mocks.save.mockResolvedValue({ count: 0 })
  expect(await enrichModelObservations()).toMatchObject({
    enriched: 0,
    failures: 1,
  })
})
