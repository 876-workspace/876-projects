import { findUnsafeExportSvg, type RichDoc } from '@876/projects/richdoc'
import {
  readBoundedStream,
  StreamLimitExceededError,
} from '../../platform/read-bounded-stream.js'

/**
 * Self-contained export asset policy (E1). Remote bytes are embedded only
 * from explicitly approved https hosts, within documented budgets, and
 * never from signed/parameterized URLs (credential-leak guard). Anything
 * else stays a disclosed external reference — and then the file is
 * honestly reported as not self-contained.
 */

export const PLAN_EXPORT_ASSET_BUDGETS = {
  perAssetBytes: 524288,
  totalBytes: 2097152,
  maxAssets: 20,
} as const

const EMBEDDABLE_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
])

export interface ExportExternalRef {
  url: string
  reason: string
}

export interface EmbedExportImagesResult {
  embedded: Map<string, string>
  externalRefs: ExportExternalRef[]
  assetsEmbedded: { count: number; bytes: number }
}

type FetchImpl = (
  input: string,
  init?: { redirect?: RequestRedirect; signal?: AbortSignal }
) => Promise<{
  status: number
  headers: { get(name: string): string | null }
  body: ReadableStream<Uint8Array> | null
}>

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Image URLs in document order, deduplicated. */
export function collectExportImageUrls(doc: RichDoc): string[] {
  const urls: string[] = []
  const seen = new Set<string>()
  for (const block of doc.blocks) {
    if (block.type !== 'image') continue
    const url = (block.data as { url?: unknown }).url
    if (typeof url !== 'string' || seen.has(url)) continue
    seen.add(url)
    urls.push(url)
  }
  return urls
}

function refusal(url: string, reason: string): ExportExternalRef {
  return { url, reason }
}

export async function embedExportImages(
  urls: readonly string[],
  options: {
    allowedHosts: readonly string[]
    fetchImpl: FetchImpl
    budgets?: {
      perAssetBytes: number
      totalBytes: number
      maxAssets: number
    }
    timeoutMs?: number
  }
): Promise<EmbedExportImagesResult> {
  const budgets = options.budgets ?? PLAN_EXPORT_ASSET_BUDGETS
  const timeoutMs = options.timeoutMs ?? 10000
  const embedded = new Map<string, string>()
  const externalRefs: ExportExternalRef[] = []
  let totalBytes = 0

  for (const url of urls) {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      externalRefs.push(refusal(url, 'not an absolute url'))
      continue
    }
    if (parsed.protocol !== 'https:') {
      externalRefs.push(refusal(url, 'only https embeds are permitted'))
      continue
    }
    if (parsed.search !== '' || parsed.hash !== '') {
      externalRefs.push(
        refusal(url, 'signed or parameterized urls are never embedded')
      )
      continue
    }
    if (!options.allowedHosts.includes(parsed.hostname)) {
      externalRefs.push(refusal(url, 'host is not approved for embedding'))
      continue
    }
    if (embedded.size >= budgets.maxAssets) {
      externalRefs.push(refusal(url, 'asset count budget exceeded'))
      continue
    }
    let response: Awaited<ReturnType<FetchImpl>>
    try {
      response = await options.fetchImpl(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      externalRefs.push(refusal(url, 'asset fetch failed'))
      continue
    }
    if (response.status < 200 || response.status >= 300) {
      externalRefs.push(
        refusal(url, `asset fetch returned status ${response.status}`)
      )
      continue
    }
    const contentType = (response.headers.get('content-type') ?? '')
      .split(';')[0]!
      .trim()
      .toLowerCase()
    if (!EMBEDDABLE_CONTENT_TYPES.has(contentType)) {
      externalRefs.push(
        refusal(
          url,
          `content type ${contentType || 'unknown'} is not embeddable`
        )
      )
      continue
    }
    const declared = Number(response.headers.get('content-length') ?? NaN)
    if (Number.isFinite(declared) && declared > budgets.perAssetBytes) {
      externalRefs.push(refusal(url, 'exceeds the per-asset byte budget'))
      continue
    }
    let bytes: Buffer
    const byteLimit = Math.min(
      budgets.perAssetBytes,
      budgets.totalBytes - totalBytes
    )
    try {
      bytes = await readBoundedStream(response.body, byteLimit)
    } catch (error) {
      if (error instanceof StreamLimitExceededError) {
        externalRefs.push(
          refusal(
            url,
            byteLimit === budgets.perAssetBytes
              ? 'exceeds the per-asset byte budget'
              : 'exceeds the total embed budget'
          )
        )
        continue
      }
      externalRefs.push(refusal(url, 'asset body could not be read'))
      continue
    }
    if (bytes.byteLength > budgets.perAssetBytes) {
      externalRefs.push(refusal(url, 'exceeds the per-asset byte budget'))
      continue
    }
    if (totalBytes + bytes.byteLength > budgets.totalBytes) {
      externalRefs.push(refusal(url, 'exceeds the total embed budget'))
      continue
    }
    if (contentType === 'image/svg+xml' || parsed.pathname.endsWith('.svg')) {
      const text = Buffer.from(bytes).toString('utf8')
      const reasons = findUnsafeExportSvg(text)
      if (reasons.length > 0) {
        externalRefs.push(refusal(url, `svg refused: ${reasons.join(', ')}`))
        continue
      }
    }
    const dataUri = `data:${contentType};base64,${Buffer.from(bytes).toString('base64')}`
    embedded.set(url, dataUri)
    totalBytes += bytes.byteLength
  }

  return {
    embedded,
    externalRefs,
    assetsEmbedded: { count: embedded.size, bytes: totalBytes },
  }
}

/**
 * Rewrites embedded `<img src>` occurrences to data URIs. Matches the
 * A2 renderer's attribute escaping so URLs containing `&` still match.
 */
export function rewriteEmbeddedSources(
  bodyHtml: string,
  embedded: ReadonlyMap<string, string>
): string {
  let out = bodyHtml
  for (const [url, dataUri] of embedded) {
    out = out.split(`src="${escapeHtmlAttr(url)}"`).join(`src="${dataUri}"`)
  }
  return out
}
