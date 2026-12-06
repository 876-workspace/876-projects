import { createHash } from 'node:crypto'

export type GuardedFetchResult =
  | { status: 'not-modified' }
  | {
      status: 'ok'
      etag: string | null
      contentHash: string
      rawText: string
      body: unknown
    }

// Shared guarded JSON downloader for external AI catalog sources.
// Enforces timeout, size limit, and no redirects so bulk fetches never
// follow untrusted redirects or exhaust process memory.
export async function fetchGuardedJson(options: {
  url: string
  timeoutMs: number
  maxBytes: number
  etag?: string | null
  fetcher?: typeof fetch
}): Promise<GuardedFetchResult> {
  const fetcher = options.fetcher ?? fetch
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.etag) headers['If-None-Match'] = options.etag

  const response = await fetcher(options.url, {
    signal: AbortSignal.timeout(options.timeoutMs),
    redirect: 'error',
    headers,
  })

  if (response.status === 304) return { status: 'not-modified' }
  if (!response.ok) throw new Error(`Catalogue HTTP ${response.status}`)

  const reader = response.body?.getReader()
  if (!reader) throw new Error('Missing catalogue body')

  const decoder = new TextDecoder()
  const hash = createHash('sha256')
  let size = 0
  let rawText = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > options.maxBytes) throw new Error('Catalogue too large')
      hash.update(value)
      rawText += decoder.decode(value, { stream: true })
    }
    rawText += decoder.decode()
    return {
      status: 'ok',
      etag: response.headers.get('etag'),
      contentHash: hash.digest('hex'),
      rawText,
      body: JSON.parse(rawText) as unknown,
    }
  } finally {
    await reader.cancel()
  }
}
