import type { AppError } from '@876/core/types/errors'
import type {
  DocumentBatchRequest,
  DocumentRenderRequest,
} from './render-payload'

type Result<T> = { data: T; error: null } | { data: null; error: AppError }
type RenderData = {
  bytes: Uint8Array
  pageCount: number
  sha256: string
  /** The renderer and version that produced the bytes, when it says. */
  renderer: string | null
}
const unreachable: AppError = {
  code: 'documents/unreachable',
  message: 'Could not reach the Documents service.',
}
const invalidResponse: AppError = {
  code: 'documents/invalid-response',
  message: 'The Documents service returned an invalid response.',
}

export function createDocumentsClient(config: {
  baseUrl: string
  apiKey: string
  requestId?: string
}) {
  async function send(
    path: string,
    request: DocumentRenderRequest | DocumentBatchRequest,
    batch: boolean
  ): Promise<Result<RenderData & { contentType: string }>> {
    let response: Response
    try {
      response = await fetch(new URL(path, config.baseUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-876-documents-key': config.apiKey,
          ...(config.requestId ? { 'x-request-id': config.requestId } : {}),
        },
        body: JSON.stringify(request),
      })
    } catch {
      return { data: null, error: unreachable }
    }
    if (!response.ok) {
      let body: unknown
      try {
        body = await response.json()
      } catch {
        return { data: null, error: invalidResponse }
      }
      if (typeof body === 'object' && body !== null && 'error' in body) {
        const error = body.error
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          'message' in error &&
          typeof error.code === 'string' &&
          typeof error.message === 'string'
        )
          return {
            data: null,
            error: { code: error.code, message: error.message },
          }
      }
      return { data: null, error: invalidResponse }
    }
    const contentType =
      response.headers.get('content-type')?.split(';')[0] ?? ''
    const expected =
      batch && 'mode' in request && request.mode === 'zip'
        ? 'application/zip'
        : 'application/pdf'
    const pageCount = Number(response.headers.get('x-document-page-count'))
    const sha256 = response.headers.get('x-document-sha256') ?? ''
    const renderer = response.headers.get('x-document-renderer')
    if (
      contentType !== expected ||
      !Number.isSafeInteger(pageCount) ||
      pageCount < 1 ||
      !/^[a-f0-9]{64}$/.test(sha256)
    )
      return { data: null, error: invalidResponse }
    try {
      return {
        data: {
          bytes: new Uint8Array(await response.arrayBuffer()),
          pageCount,
          sha256,
          renderer,
          contentType,
        },
        error: null,
      }
    } catch {
      return { data: null, error: invalidResponse }
    }
  }
  return {
    async render(request: DocumentRenderRequest): Promise<Result<RenderData>> {
      const result = await send('/v1/render', request, false)
      if (result.error) return result
      const { bytes, pageCount, sha256, renderer } = result.data
      return { data: { bytes, pageCount, sha256, renderer }, error: null }
    },
    renderBatch(request: DocumentBatchRequest) {
      return send('/v1/render/batch', request, true)
    },
  }
}
