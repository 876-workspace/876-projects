import { describe, expect, it, vi } from 'vitest'
import { createModelDiscovery } from '../ai-catalog.discovery.js'

const response = (data: unknown) => new Response(JSON.stringify(data))

describe('model discovery enrichment', () => {
  it('matches exact provider IDs, caches the public catalogue, and never sends private names', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        response({
          acme: {
            id: 'acme',
            models: { case: { id: 'CaseSensitive', name: 'Model' } },
          },
        })
      )
    const discover = createModelDiscovery(fetcher)
    expect(
      (
        await discover({
          reportedProviderKey: 'acme',
          rawModelIdentifier: 'CaseSensitive',
        })
      ).candidates
    ).toEqual([
      {
        source: 'models.dev',
        sourceModelId: 'CaseSensitive',
        name: 'Model',
        servingProviderKey: 'acme',
        revision: null,
      },
    ])
    expect(
      (
        await discover({
          reportedProviderKey: 'acme',
          rawModelIdentifier: 'casesensitive',
        })
      ).candidates
    ).toEqual([])
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://models.dev/api.json')
  })

  it('does not query Hugging Face for an ambiguous slash name', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const result = await createModelDiscovery(fetcher)({
      rawModelIdentifier: 'private/secret',
      reportedProviderKey: null,
    })
    expect(result.candidates).toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('pins explicit Hugging Face references to a commit without calling it a serving provider', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ id: 'org/model', sha: 'a'.repeat(40) }))
    const result = await createModelDiscovery(fetcher)({
      rawModelIdentifier: 'org/model@main',
      reportedProviderKey: 'huggingface',
    })
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      'https://huggingface.co/api/models/org/model/revision/main'
    )
    expect(result.candidates[0]).toMatchObject({
      revision: 'a'.repeat(40),
      servingProviderKey: null,
    })
  })

  it('rejects URL and traversal references without making a request', async () => {
    const fetcher = vi.fn<typeof fetch>()
    for (const rawModelIdentifier of ['https://localhost/secret', '../model'])
      await createModelDiscovery(fetcher)({
        rawModelIdentifier,
        reportedProviderKey: 'huggingface',
      })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('continues to Vercel when models.dev is unavailable and preserves creator/model', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(
        response({ data: [{ id: 'creator/new', name: 'New' }] })
      )
    const result = await createModelDiscovery(fetcher)({
      rawModelIdentifier: 'creator/new',
      reportedProviderKey: 'vercel',
    })
    expect(result.failures).toEqual(['models.dev'])
    expect(result.candidates[0]).toMatchObject({
      source: 'vercel',
      sourceModelId: 'creator/new',
      servingProviderKey: null,
    })
  })

  it('keeps unknown models unresolved on malformed catalogue data', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response('bad data'))
    expect(
      await createModelDiscovery(fetcher)({
        rawModelIdentifier: 'future-9',
        reportedProviderKey: 'new-provider',
      })
    ).toEqual({ candidates: [], failures: ['models.dev'] })
  })
})
