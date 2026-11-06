import {
  RECORD_ATTACHMENT_RELATION,
  RECORD_ATTACHMENT_SOURCE_APP_ID,
  attachmentContentCapability,
  normalizeAttachmentContentType,
} from '@876/projects/contracts'

import { assertSafeWebhookUrl } from '../../platform/ssrf.js'
import {
  StreamLimitExceededError,
  readBoundedStream,
} from '../../platform/read-bounded-stream.js'
import { providers } from '../../providers/index.js'
import type { LinearAttachment } from './linear-import.types.js'

/** Importer ceiling; the Storage route enforces its own, larger one as well. */
export const LINEAR_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
const ACTOR = 'system'

export type AttachmentCopyResult =
  { ok: true; fileId: string } | { ok: false; reason: string }

function fileNameFor(attachment: LinearAttachment, url: URL): string {
  const fromUrl = decodeURIComponent(url.pathname.split('/').pop() ?? '')
  return (attachment.title?.trim() || fromUrl || 'attachment')
    .replaceAll(/[\\/\u0000-\u001f]/g, '_')
    .slice(0, 200)
}

/**
 * Copies the bytes of one Linear attachment through the Storage upload
 * contract (`projects.attachment` route, resource link on the Issue). The
 * download carries no credentials and never follows redirects. Every failure
 * returns a reason; the caller keeps the original URL and records a problem.
 */
export async function copyLinearAttachment(input: {
  organizationId: string
  issueId: string
  attachment: LinearAttachment
  fetchImpl?: typeof fetch
}): Promise<AttachmentCopyResult> {
  const doFetch = input.fetchImpl ?? fetch
  let url: URL
  try {
    url = new URL(input.attachment.url)
  } catch {
    return { ok: false, reason: 'The attachment URL is not valid.' }
  }
  if (url.protocol !== 'https:')
    return { ok: false, reason: 'Only https attachment URLs are copied.' }
  const safe = await assertSafeWebhookUrl(url.toString())
  if (!safe.ok)
    return { ok: false, reason: 'The attachment host is not allowed.' }

  let bytes: Buffer
  let contentType: string
  try {
    const response = await doFetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    if (!response.ok)
      return {
        ok: false,
        reason: `Download failed with status ${response.status}.`,
      }
    contentType = normalizeAttachmentContentType(
      response.headers.get('content-type') ?? ''
    )
    if (attachmentContentCapability(contentType) === null)
      return {
        ok: false,
        reason: `Content type '${contentType || 'unknown'}' is not allowed.`,
      }
    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > LINEAR_ATTACHMENT_MAX_BYTES)
      return { ok: false, reason: 'The attachment exceeds the size limit.' }
    bytes = await readBoundedStream(response.body, LINEAR_ATTACHMENT_MAX_BYTES)
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof StreamLimitExceededError
          ? 'The attachment exceeds the size limit.'
          : 'The attachment could not be downloaded.',
    }
  }
  if (bytes.byteLength === 0)
    return { ok: false, reason: 'The attachment is empty.' }

  const storage = providers.storage.createClient()
  const started = await storage.uploads.create({
    route_key: 'projects.attachment',
    owner_type: 'organization',
    owner_id: input.organizationId,
    actor_user_id: ACTOR,
    source_app_id: RECORD_ATTACHMENT_SOURCE_APP_ID,
    file_name: fileNameFor(input.attachment, url),
    content_type: contentType,
    size_bytes: bytes.byteLength,
  })
  if (started.error !== null || !started.data)
    return { ok: false, reason: 'Storage refused the upload.' }
  const session = started.data
  try {
    const body: BodyInit =
      session.upload_body === 'multipart'
        ? (() => {
            const form = new FormData()
            form.append(
              'file',
              new Blob([new Uint8Array(bytes)], { type: contentType }),
              fileNameFor(input.attachment, url)
            )
            return form
          })()
        : new Uint8Array(bytes)
    const put = await doFetch(session.upload_url, {
      method: session.method,
      headers: { ...session.headers },
      body,
      signal: AbortSignal.timeout(30000),
    })
    if (!put.ok) return { ok: false, reason: 'Storage rejected the bytes.' }
  } catch {
    return { ok: false, reason: 'The bytes could not be sent to Storage.' }
  }
  const completed = await storage.uploads.complete(session.id)
  if (
    completed.error !== null ||
    !completed.data ||
    completed.data.status !== 'ready' ||
    completed.data.owner_id !== input.organizationId
  )
    return { ok: false, reason: 'Storage could not verify the upload.' }
  const linked = await storage.resourceLinks.create(
    {
      file_id: completed.data.id,
      app_id: RECORD_ATTACHMENT_SOURCE_APP_ID,
      resource_type: 'issue',
      resource_id: input.issueId,
      relation: RECORD_ATTACHMENT_RELATION,
      owner_type: 'organization',
      owner_id: input.organizationId,
      actor_user_id: ACTOR,
    },
    {
      sourceAppId: RECORD_ATTACHMENT_SOURCE_APP_ID,
      actorOrgId: input.organizationId,
      actorUserId: ACTOR,
    }
  )
  if (linked.error !== null || !linked.data)
    return { ok: false, reason: 'The file could not be linked to the Issue.' }
  return { ok: true, fileId: completed.data.id }
}
