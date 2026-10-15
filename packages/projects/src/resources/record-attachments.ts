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
    return `?${search.toString()}`
  }
  function toContentQuery(query: ReadRecordAttachmentContentQuery) {
    const search = new URLSearchParams({
      resourceType: query.resourceType,
      resourceId: query.resourceId,
    })
    return `?${search.toString()}`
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
      return {
        data: {
          bytes: new Uint8Array(await response.arrayBuffer()),
          contentType,
        },
        error: null,
      }
    },
  }
}
