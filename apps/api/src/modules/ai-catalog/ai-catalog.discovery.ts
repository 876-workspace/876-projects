import { z } from 'zod'
import { CATALOG_SOURCE_PRIORITIES } from './ai-catalog.merge.js'
import { fetchGuardedJson } from './sources/catalog-fetch.js'

export const HUGGINGFACE_SOURCE_KEY = 'huggingface' as const
export const HUGGINGFACE_SOURCE = {
  key: HUGGINGFACE_SOURCE_KEY,
  name: 'Hugging Face',
  type: 'aggregator',
  priority: CATALOG_SOURCE_PRIORITIES.huggingface,
} as const

export function huggingFaceExternalUrl(repo: string): string {
  return `https://huggingface.co/${repo}`
}

const record = z.record(z.string(), z.unknown())
const modelSchema = z.object({ id: z.string(), name: z.string().optional() })
const providerSchema = z.object({
  id: z.string(),
  models: z.record(z.string(), modelSchema),
})

export type DiscoveryCandidate = {
  source: 'models.dev' | 'vercel' | 'huggingface'
  sourceModelId: string
  name: string | null
  servingProviderKey: string | null
  revision: string | null
}

// Catalogue discovery is enrichment, never proof of execution identity. Bulk
// catalogues are downloaded without sending private deployment identifiers.
// Instances are per maintenance batch, bounding cache lifetime and memory.
export function createModelDiscovery(fetcher: typeof fetch = fetch) {
  const downloads = new Map<string, Promise<unknown>>()
  async function download(url: string): Promise<unknown> {
    let pending = downloads.get(url)
    if (!pending) {
      pending = (async () => {
        const result = await fetchGuardedJson({
          url,
          timeoutMs: 8000,
          maxBytes: 16 * 1024 * 1024,
          fetcher,
        })
        if (result.status !== 'ok') throw new Error('Unexpected 304 response')
        return result.body
      })()
      downloads.set(url, pending)
    }
    return pending
  }

  return async function discover(input: {
    rawModelIdentifier: string
    reportedProviderKey: string | null
  }): Promise<{ candidates: DiscoveryCandidate[]; failures: string[] }> {
    const candidates: DiscoveryCandidate[] = []
    const failures: string[] = []
    const raw = input.rawModelIdentifier.trim()
    const provider = input.reportedProviderKey
    // Hugging Face needs an explicit registry hint. A slash is insufficient.
    if (provider === HUGGINGFACE_SOURCE_KEY) {
      const match = /^([\w.-]+\/[\w.-]+)(?:@([\w.\/-]+))?$/.exec(raw)
      if (
        !match ||
        match[1]!.split('/').some((part) => part === '.' || part === '..')
      )
        return { candidates, failures }
      const repo = match[1]!
      const revision = match[2]
      const url = `https://huggingface.co/api/models/${repo}${revision ? `/revision/${encodeURIComponent(revision)}` : ''}`
      try {
        const result = z
          .object({ id: z.string(), sha: z.string().regex(/^[a-f0-9]{40}$/) })
          .parse(await download(url))
        if (result.id === repo)
          candidates.push({
            source: HUGGINGFACE_SOURCE_KEY,
            sourceModelId: repo,
            name: repo,
            servingProviderKey: null,
            revision: result.sha,
          })
      } catch {
        failures.push(HUGGINGFACE_SOURCE_KEY)
      }
      return { candidates, failures }
    }

    // Exact provider-scoped lookups only. An unknown provider remains valid;
    // never strip a creator prefix or search every provider for a bare name.
    if (!provider) return { candidates, failures }
    try {
      const catalogue = record.parse(
        await download('https://models.dev/api.json')
      )
      const parsed = providerSchema.safeParse(catalogue[provider])
      const model =
        parsed.success && parsed.data.id === provider
          ? Object.values(parsed.data.models).find((entry) => entry.id === raw)
          : undefined
      if (model)
        candidates.push({
          source: 'models.dev',
          sourceModelId: model.id,
          name: model.name ?? null,
          servingProviderKey: provider,
          revision: null,
        })
    } catch {
      failures.push('models.dev')
    }

    // Vercel IDs identify creator/model; they do not establish which upstream
    // inference provider actually served a gateway request.
    if (provider === 'vercel' || provider === 'vercel-ai-gateway') {
      try {
        const catalogue = z
          .object({ data: z.array(modelSchema) })
          .parse(await download('https://ai-gateway.vercel.sh/v1/models'))
        const model = catalogue.data.find((entry) => entry.id === raw)
        if (model)
          candidates.push({
            source: 'vercel',
            sourceModelId: model.id,
            name: model.name ?? null,
            servingProviderKey: null,
            revision: null,
          })
      } catch {
        failures.push('vercel')
      }
    }
    return { candidates, failures }
  }
}
