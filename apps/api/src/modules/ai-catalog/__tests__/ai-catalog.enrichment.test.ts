import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  discover: vi.fn(),
  ensureCatalogSource: vi.fn(),
  findModelRow: vi.fn(),
  upsertExternalRef: vi.fn(),
}))
vi.mock('../ai-catalog.repository.js', () => ({
  listReconciliationCandidates: mocks.list,
  saveObservationEnrichment: mocks.save,
  ensureCatalogSource: mocks.ensureCatalogSource,
  findModelRow: mocks.findModelRow,
  upsertExternalRef: mocks.upsertExternalRef,
}))
vi.mock('../ai-catalog.discovery.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../ai-catalog.discovery.js')>()
  return {
    ...actual,
    createModelDiscovery: () => mocks.discover,
  }
})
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

it('writes huggingface source (priority 600) and external ref when Hugging Face enrichment matches a model', async () => {
  mocks.list.mockResolvedValue([
    {
      ...observation,
      rawModelIdentifier: 'deepseek-ai/DeepSeek-R1',
      reportedProviderKey: 'huggingface',
      resolvedModelKey: 'deepseek-r1',
    },
  ])
  mocks.discover.mockResolvedValue({
    candidates: [
      {
        source: 'huggingface',
        sourceModelId: 'deepseek-ai/DeepSeek-R1',
        name: 'deepseek-ai/DeepSeek-R1',
        servingProviderKey: null,
        revision: 'a'.repeat(40),
      },
    ],
    failures: [],
  })

  await enrichModelObservations()

  expect(mocks.ensureCatalogSource).toHaveBeenCalledWith(
    expect.objectContaining({
      key: 'huggingface',
      name: 'Hugging Face',
      priority: 600,
    })
  )
  expect(mocks.upsertExternalRef).toHaveBeenCalledWith(
    expect.objectContaining({
      entityType: 'model',
      entityKey: 'deepseek-r1',
      sourceKey: 'huggingface',
      externalId: 'deepseek-ai/DeepSeek-R1',
      externalUrl: 'https://huggingface.co/deepseek-ai/DeepSeek-R1',
    })
  )
})
