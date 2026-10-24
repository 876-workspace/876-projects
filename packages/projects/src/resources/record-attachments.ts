import { credentialHeaders } from '../credential-headers'
import {
  recordAttachmentListEnvelopeSchema,
  type ListRecordAttachmentsQuery,
  type ReadRecordAttachmentContentQuery,
} from '../record-attachments'
import { request } from '../request'
import type { Runtime } from '../runtime'
import type { ClientError, RequestOptions, Result } from '../types'

export function createRecordAttachmentsResource(runtime: Runtime) {
  function root(org: string) {
    return `/v1/organizations/${encodeURIComponent(org)}/record-attachments`
  }
  function toListQuery(query: ListRecordAttachmentsQuery) {
    const search = new URLSearchParams({
      resourceType: query.resourceType,
      resourceId: query.resourceId,
    })
    if (query.includeComments !== undefined)
      search.set('includeComments', query.includeComments ? 'true' : 'false')
    if (query.limit !== undefined) search.set('limit', String(query.limit))
    if (query.cursor !== undefined) search.set('cursor', query.cursor)
    return `?${search.toString()}`
  }
  function toContentQuery(query: ReadRecordAttachmentContentQuery) {
    const search = new URLSearchParams({
      resourceType: query.resourceType,
      resourceId: query.resourceId,
    })
    if (query.offset !== undefined) search.set('offset', String(query.offset))
    return `?${search.toString()}`
  }
  function parseContentRange(header: string | null): {
    start: number
    end: number
    total: number
  } | null {
    if (header === null) return null
    const windowed = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header.trim())
    if (windowed)
      return {
        start: Number(windowed[1]),
        end: Number(windowed[2]),
        total: Number(windowed[3]),
      }
    const empty = /^bytes \*\/(\d+)$/.exec(header.trim())
    if (empty) {
      const total = Number(empty[1])
      return { start: total, end: total - 1, total }
    }
    return null
  }
  function actorHeaders(actorUserId?: string) {
    return actorUserId ? { 'x-876-actor-user-id': actorUserId } : undefined
  }
  return {
    list(
      org: string,
      query: ListRecordAttachmentsQuery,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}${toListQuery(query)}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        recordAttachmentListEnvelopeSchema
      )
    },
    /**
     * Reads exact attachment bytes for on-demand retrieval. The API verifies
     * the file is linked to the record and enforces the size cap; a file URL
     * is never a substitute for these bytes.
     */
    async readContent(
      org: string,
      fileId: string,
      query: ReadRecordAttachmentContentQuery,
      actorUserId?: string,
      options: RequestOptions = {}
    ): Promise<
      Result<{
        bytes: Uint8Array
        contentType: string
        /** Window start the server actually served (snapped to UTF-8). */
        startOffset: number
        /** Total file bytes. */
        totalBytes: number
        /** Resume offset, or null when this window completes the file. */
        nextOffset: number | null
      }>
    > {
      const credential = await credentialHeaders(runtime)
      if (!credential || credential.error)
        return {
          data: null,
          error: {
            code: 'projects/not-configured',
            message: 'The Projects client is not configured.',
          } satisfies ClientError,
        }
      const response = await runtime.fetch(
        `${runtime.baseUrl}${root(org)}/${encodeURIComponent(fileId)}/content${toContentQuery(query)}`,
        {
          method: 'GET',
          headers: {
            ...actorHeaders(actorUserId),
            ...credential.data,
            ...((options.agentSessionId ?? runtime.agentSessionId) ? { 'x-876-agent-session': options.agentSessionId ?? runtime.agentSessionId! } : {}),
            ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
          },
          signal: options.signal,
        }
      )
      const contentType = response.headers.get('content-type') ?? ''
      if (!response.ok) {
        const envelope = (await response.json().catch(() => null)) as {
          error?: ClientError
        } | null
        return {
          data: null,
          error: envelope?.error ?? {
            code: 'projects/invalid-response',
            message: 'The Projects service returned an invalid response.',
          },
        }
      }
      const bytes = new Uint8Array(await response.arrayBuffer())
      const range = parseContentRange(response.headers.get('content-range'))
      const totalBytes = range?.total ?? bytes.byteLength
      const startOffset = range?.start ?? 0
      const end = range?.end ?? bytes.byteLength - 1
      return {
        data: {
          bytes,
          contentType,
          startOffset,
          totalBytes,
          nextOffset: end + 1 < totalBytes ? end + 1 : null,
        },
        error: null,
      }
    },
  }
}
