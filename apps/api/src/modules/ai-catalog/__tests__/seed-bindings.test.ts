import { describe, expect, it } from 'vitest'
import { SEED_HARNESS_MODELS } from '@876/projects/ai-catalog/seed'
import { loadModelsDevSnapshot } from '../sources/models-dev.snapshot.js'
import { parseModelsDevCatalog } from '../sources/models-dev.js'
import { mapModelsDevCatalog } from '../sources/models-dev.mapping.js'

describe('seed harness-model bindings against models.dev snapshot', () => {
  it('references only bare model keys present in the bundled models.dev snapshot', async () => {
    const rawSnapshot = await loadModelsDevSnapshot()
    const parsed = parseModelsDevCatalog(rawSnapshot)
    const mapped = mapModelsDevCatalog(parsed)
    const snapshotModelKeys = new Set(mapped.models.map((model) => model.key))

    const unknownKeys = [
      ...new Set(
        SEED_HARNESS_MODELS.map((binding) => binding.modelKey).filter(
          (modelKey) => !snapshotModelKeys.has(modelKey)
        )
      ),
    ].sort()

    expect(
      unknownKeys,
      `Unknown modelKeys in SEED_HARNESS_MODELS not found in models.dev snapshot: ${unknownKeys.join(', ')}`
    ).toEqual([])
  })
})
