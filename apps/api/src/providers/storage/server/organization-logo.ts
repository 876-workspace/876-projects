import 'server-only'

import { z } from 'zod'

import type { StorageClient } from '../client.js'
import type { File } from '@876/projects/shared/storage/types/files'
import type { UploadSession } from '@876/projects/shared/storage/types/uploads'

/**
 * The organization logo: one Storage file per organization, uploaded through
 * the server-declared `organization.primaryLogo` route and referenced from the
 * Core organization (`logo_file_id` canonical, `logo_url` a cache).
 *
 * Every host that lets an organization change its logo runs this one flow and
 * supplies only the Core read/write, so the ready-before-switch ordering in
 * `.claude/rules/storage-architecture.md` is implemented once.
 */
export const ORGANIZATION_LOGO_ROUTE_KEY = 'organization.primaryLogo'
export const ORGANIZATION_LOGO_PURPOSE = 'organization_logo'
export const ORGANIZATION_LOGO_CONTENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const
/** Mirrors the Storage route's `max_size_bytes`; Storage enforces it again. */
export const ORGANIZATION_LOGO_MAX_BYTES = 5 * 1024 * 1024

/** The file a member is about to upload, as declared by the browser. */
export const organizationLogoStartSchema = z.strictObject({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum(ORGANIZATION_LOGO_CONTENT_TYPES),
  sizeBytes: z.number().int().positive().max(ORGANIZATION_LOGO_MAX_BYTES),
})

export type OrganizationLogoStart = z.infer<typeof organizationLogoStartSchema>

/** One host route for both steps, discriminated by `action`. */
export const organizationLogoUploadRequestSchema = z.discriminatedUnion(
  'action',
  [
    organizationLogoStartSchema.extend({ action: z.literal('start') }),
    z.strictObject({
      action: z.literal('complete'),
      sessionId: z.string().trim().min(1).max(128),
    }),
  ]
)

export type OrganizationLogoUploadRequest = z.infer<
  typeof organizationLogoUploadRequestSchema
>

export interface OrganizationLogoTarget {
  organizationId: string
  userId: string
}

/** A failure the host renders through its own error registry. */
export interface OrganizationLogoError {
  code: string
  message: string
}

export interface OrganizationLogoOptions {
  sourceAppId: string
  storage: Pick<StorageClient, 'uploads' | 'files'>
  /** The organization's current `logo_file_id`, read before anything changes. */
  currentFileId: () => Promise<
    | { data: string | null; error: null }
    | { data: null; error: OrganizationLogoError }
  >
}

export type OrganizationLogoResult<T> =
  { data: T; error: null } | { data: null; error: OrganizationLogoError }

function fail(code: string, message: string) {
  return { data: null, error: { code, message } }
}

async function retire(
  fileId: string,
  target: OrganizationLogoTarget,
  options: OrganizationLogoOptions,
  replacedBy: string | null
) {
  const deleted = await options.storage.files.delete(fileId, {
    sourceAppId: options.sourceAppId,
    actorOrgId: target.organizationId,
  })
  // The organization already points at the right image; a leftover file is
  // the orphan sweep's to collect, so this never rolls the switch back.
  if (deleted.error || !deleted.data)
    console.error(
      `storage.organization_logo.cleanup_failed organization=${target.organizationId} old=${fileId} new=${replacedBy ?? 'none'}`
    )
}

/** Opens a signed upload on the organization logo route. */
export async function startOrganizationLogoUpload(
  // Storage's route policy is the authority on type and size; a host may
  // pre-validate with `organizationLogoStartSchema` but need not.
  file: { fileName: string; contentType: string; sizeBytes: number },
  target: OrganizationLogoTarget,
  options: Pick<OrganizationLogoOptions, 'sourceAppId' | 'storage'>
): Promise<OrganizationLogoResult<UploadSession>> {
  const started = await options.storage.uploads.create({
    route_key: ORGANIZATION_LOGO_ROUTE_KEY,
    owner_type: 'organization',
    owner_id: target.organizationId,
    actor_user_id: target.userId,
    source_app_id: options.sourceAppId,
    file_name: file.fileName,
    content_type: file.contentType,
    size_bytes: file.sizeBytes,
  })
  return started.error
    ? { data: null, error: started.error }
    : { data: started.data, error: null }
}

/**
 * Verifies a finished upload, attaches it to the organization, and only then
 * retires the previous logo — so a failed upload or a failed attach never
 * leaves the organization without an image. Storage failures keep Storage's
 * own error codes.
 */
export async function completeOrganizationLogoUpload(
  sessionId: string,
  target: OrganizationLogoTarget,
  options: OrganizationLogoOptions & {
    /** Points the organization at the new file; null on success. */
    attach: (logo: {
      fileId: string
      url: string
    }) => Promise<OrganizationLogoError | null>
  }
): Promise<OrganizationLogoResult<File>> {
  const current = await options.currentFileId()
  if (current.error) return { data: null, error: current.error }

  const completed = await options.storage.uploads.complete(sessionId)
  if (completed.error) return { data: null, error: completed.error }

  const file = completed.data
  if (
    file.owner_type !== 'organization' ||
    file.owner_id !== target.organizationId ||
    file.purpose !== ORGANIZATION_LOGO_PURPOSE
  )
    return fail(
      'storage/invalid-owner',
      'The uploaded file is not a logo for this organization.'
    )
  if (file.status !== 'ready' || !file.url)
    return fail(
      'storage/upload-verification-failed',
      'The uploaded logo could not be verified. Please try again.'
    )

  const attachError = await options.attach({ fileId: file.id, url: file.url })
  if (attachError) return { data: null, error: attachError }

  if (current.data && current.data !== file.id)
    await retire(current.data, target, options, file.id)

  return { data: file, error: null }
}

/**
 * Removes the organization logo: the reference is cleared first, so a failed
 * delete leaves a detached file rather than a dangling reference.
 */
export async function removeOrganizationLogo(
  target: OrganizationLogoTarget,
  options: OrganizationLogoOptions & {
    /** Clears the organization's logo reference; null on success. */
    detach: () => Promise<OrganizationLogoError | null>
  }
): Promise<OrganizationLogoResult<{ removed: boolean }>> {
  const current = await options.currentFileId()
  if (current.error) return { data: null, error: current.error }
  if (!current.data) return { data: { removed: false }, error: null }

  const detachError = await options.detach()
  if (detachError) return { data: null, error: detachError }

  await retire(current.data, target, options, null)
  return { data: { removed: true }, error: null }
}
