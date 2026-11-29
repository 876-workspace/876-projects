'use client'

import type {
  AttachmentLinkRef,
  AttachmentResourceRef,
  AttachmentUploadSession,
} from '@/types/attachments'

import { request } from './request.js'
import {
  putToSignedUrl,
  signedUploadFailure,
  type SignedPutResult,
} from './signed-upload.js'
import type { ClientResult } from '@/types/client'

type UploadSessionParams = AttachmentResourceRef & {
  fileName: string
  contentType: string
  sizeBytes: number
}

type CompleteUploadParams = AttachmentResourceRef & { sessionId: string }

type LinkFileParams = AttachmentResourceRef & { fileId: string }

type UploadFileParams = AttachmentResourceRef & {
  file: File
  onProgress?: (fraction: number) => void
}

/**
 * The browser half of a Projects attachment.
 *
 * An upload is three requests, and only the middle one leaves this app: the
 * session is opened through a Projects route, the bytes go straight to the
 * signed provider URL, and completion asks Projects to verify and link the file.
 */
export const attachmentsClient = {
  createUploadSession(params: UploadSessionParams) {
    return request<AttachmentUploadSession>('/api/attachments/upload-session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },

  completeUpload(params: CompleteUploadParams) {
    return request<AttachmentLinkRef>('/api/attachments/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },

  link(params: LinkFileParams) {
    return request<AttachmentLinkRef>('/api/attachments/link', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },

  removeLink(linkId: string, params: AttachmentResourceRef) {
    const search = new URLSearchParams({
      resourceType: params.resourceType,
      resourceId: params.resourceId,
    })

    return request<{ object: string; id: string; deleted: true }>(
      `/api/attachments/link/${encodeURIComponent(linkId)}?${search.toString()}`,
      { method: 'DELETE' }
    )
  },

  async uploadFile(
    params: UploadFileParams
  ): Promise<ClientResult<AttachmentLinkRef>> {
    const { file, resourceType, resourceId, onProgress } = params

    const sessionResult = await attachmentsClient.createUploadSession({
      resourceType,
      resourceId,
      fileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
    })
    if (sessionResult.error || !sessionResult.data)
      return {
        data: null,
        error: sessionResult.error ?? {
          code: 'storage/provider-error',
          message: 'The upload could not be started.',
        },
      }

    let sent: SignedPutResult
    try {
      sent = await putToSignedUrl(sessionResult.data, file, onProgress)
    } catch {
      return {
        data: null,
        error: {
          code: 'storage/provider-error',
          message:
            'The file could not be sent to storage. Check your connection and try again.',
        },
      }
    }

    if (!sent.ok)
      return {
        data: null,
        error: signedUploadFailure(sent.status),
      }

    return attachmentsClient.completeUpload({
      sessionId: sessionResult.data.sessionId,
      resourceType,
      resourceId,
    })
  },
}
