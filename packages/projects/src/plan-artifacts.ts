import { z } from 'zod'

import { createListSchema } from './list-schema'

/**
 * Plan artifact contracts (E2): immutable interactive-HTML versions pinned by
 * RichDoc revisions, served to a sandboxed iframe with header-delivered CSP.
 *
 * Source bytes live in 876 Storage under the `projects.planArtifact` upload
 * route (attachment/app audience; the owning API arbitrates every read).
 * Each version is a distinct Storage file — versions are never mutated, so an
 * old Plan or Run snapshot keeps rendering its exact pinned bytes.
 */

/** Hard ceiling for one artifact source document (1 MiB). */
export const PLAN_ARTIFACT_MAX_SOURCE_BYTES = 1024 * 1024
/** Static text fallback shown with scripting disabled or unavailable. */
export const PLAN_ARTIFACT_MAX_FALLBACK_BYTES = 8 * 1024
/** Explicit searchable summary; source bytes are never indexed. */
export const PLAN_ARTIFACT_MAX_SUMMARY_CHARS = 4000
export const PLAN_ARTIFACT_MAX_TITLE_CHARS = 200
export const PLAN_ARTIFACT_MAX_DESCRIPTION_CHARS = 2000

export const PLAN_ARTIFACT_UPLOAD_ROUTE_KEY = 'projects.planArtifact'
export const PLAN_ARTIFACT_SOURCE_CONTENT_TYPE = 'text/html'

export const planArtifactIdSchema = z
  .string()
  .regex(/^art_[A-Za-z0-9_-]{8,64}$/, 'Expected an art_ artifact id.')

export const planArtifactStatusSchema = z.enum(['active', 'revoked', 'deleted'])

const artifactAuthorFields = {
  authorUserId: z.string().trim().min(1).max(128).optional(),
  authorExecutionId: z.string().trim().min(1).max(128).optional(),
}

export const planArtifactSchema = z.strictObject({
  object: z.literal('projects.plan-artifact'),
  id: planArtifactIdSchema,
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
  title: z.string().trim().min(1).max(PLAN_ARTIFACT_MAX_TITLE_CHARS),
  description: z.string().trim().max(PLAN_ARTIFACT_MAX_DESCRIPTION_CHARS),
  status: planArtifactStatusSchema,
  currentVersion: z.number().int().min(0),
  versionCount: z.number().int().min(0),
  authorUserId: z.string().nullable(),
  authorExecutionId: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type PlanArtifact = z.infer<typeof planArtifactSchema>

export const planArtifactVersionSchema = z.strictObject({
  object: z.literal('projects.plan-artifact-version'),
  artifactId: planArtifactIdSchema,
  version: z.number().int().min(1),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/, 'Expected a sha256 hex.'),
  byteSize: z.number().int().min(1).max(PLAN_ARTIFACT_MAX_SOURCE_BYTES),
  fileId: z.string().min(1),
  fallbackText: z.string().trim().min(1).max(PLAN_ARTIFACT_MAX_FALLBACK_BYTES),
  searchableSummary: z
    .string()
    .trim()
    .min(1)
    .max(PLAN_ARTIFACT_MAX_SUMMARY_CHARS),
  authorUserId: z.string().nullable(),
  authorExecutionId: z.string().nullable(),
  createdAt: z.number().int(),
})
export type PlanArtifactVersion = z.infer<typeof planArtifactVersionSchema>

export const planArtifactCreateSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(PLAN_ARTIFACT_MAX_TITLE_CHARS),
    description: z
      .string()
      .trim()
      .max(PLAN_ARTIFACT_MAX_DESCRIPTION_CHARS)
      .default(''),
    ...artifactAuthorFields,
  })
  .refine((value) => !(value.authorUserId && value.authorExecutionId), {
    message: 'Choose one artifact author.',
  })
export type PlanArtifactCreate = z.infer<typeof planArtifactCreateSchema>
export type PlanArtifactCreateInput = z.input<typeof planArtifactCreateSchema>

export const planArtifactUploadOpenSchema = z.strictObject({
  contentType: z.literal(PLAN_ARTIFACT_SOURCE_CONTENT_TYPE),
  sizeBytes: z.number().int().min(1).max(PLAN_ARTIFACT_MAX_SOURCE_BYTES),
  fileName: z.string().trim().min(1).max(255),
})
export type PlanArtifactUploadOpen = z.infer<
  typeof planArtifactUploadOpenSchema
>

export const planArtifactVersionCreateSchema = z
  .strictObject({
    uploadSessionId: z.string().trim().min(1).max(128),
    fallbackText: z
      .string()
      .trim()
      .min(1)
      .max(PLAN_ARTIFACT_MAX_FALLBACK_BYTES),
    searchableSummary: z
      .string()
      .trim()
      .min(1)
      .max(PLAN_ARTIFACT_MAX_SUMMARY_CHARS),
    expectedVersion: z.number().int().min(1).optional(),
    ...artifactAuthorFields,
  })
  .refine((value) => !(value.authorUserId && value.authorExecutionId), {
    message: 'Choose one artifact author.',
  })
export type PlanArtifactVersionCreate = z.infer<
  typeof planArtifactVersionCreateSchema
>
export type PlanArtifactVersionCreateInput = z.input<
  typeof planArtifactVersionCreateSchema
>

/**
 * Resolution of a pinned (artifactId, version): renderers use this, never a
 * "latest" lookup, so old revisions cannot drift. Unavailable pins keep
 * their stored fallback and are reported, never repointed.
 */
export const planArtifactResolveSchema = z.strictObject({
  object: z.literal('projects.plan-artifact-resolution'),
  artifactId: planArtifactIdSchema,
  version: z.number().int().min(1),
  status: planArtifactStatusSchema,
  available: z.boolean(),
  title: z.string(),
  description: z.string(),
  fallbackText: z.string(),
  contentHash: z.string().nullable(),
})
export type PlanArtifactResolve = z.infer<typeof planArtifactResolveSchema>

/**
 * The only sandbox capability an artifact iframe ever receives. No
 * allow-same-origin (opaque origin), no forms, popups, downloads,
 * top-navigation, or pointer/keyboard lock.
 */
export const PLAN_ARTIFACT_SANDBOX_FLAGS = 'allow-scripts'

export function buildArtifactSandbox(): string {
  return PLAN_ARTIFACT_SANDBOX_FLAGS
}

/**
 * Header-delivered Content-Security-Policy for artifact bytes. Delivered as
 * an HTTP header by the owning service; authored `<meta>` tags cannot relax
 * it (meta CSP can only further restrict, and the directives below leave no
 * room to widen execution or network).
 *
 * Residual limits (documented, not fixable by policy): CSP is not a
 * universal network firewall (browser plugin paths, DNS prefetch hints in
 * some engines), and iframe isolation grants no CPU/memory quotas — the
 * host must still unmount on abuse.
 */
export function buildArtifactContentSecurityPolicy(options: {
  /** Embedders allowed to frame the bytes; defaults to 'none' (execution disabled). */
  frameAncestors?: string
}): string {
  const ancestors = options.frameAncestors?.trim() || "'none'"
  return [
    "default-src 'none'",
    // Keep direct navigation as isolated as embedding in the host iframe.
    `sandbox ${PLAN_ARTIFACT_SANDBOX_FLAGS}`,
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    'img-src data: blob:',
    'media-src data: blob:',
    'font-src data:',
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${ancestors}`,
  ].join('; ')
}

/** Narrow validated message bridge between host and artifact iframe. */
export const artifactInstanceIdSchema = z
  .string()
  .regex(/^aif_[A-Za-z0-9_-]{8,64}$/, 'Expected an aif_ instance id.')

export const ARTIFACT_BRIDGE_MAX_MESSAGE_BYTES = 64 * 1024
export const ARTIFACT_BRIDGE_MAX_RESIZE_HEIGHT = 4096
export const ARTIFACT_BRIDGE_MAX_RESIZE_PER_SECOND = 10

export const artifactReadySchema = z.strictObject({
  type: z.literal('artifact:ready'),
  instanceId: artifactInstanceIdSchema,
})
export type ArtifactReady = z.infer<typeof artifactReadySchema>

export const artifactResizeSchema = z.strictObject({
  type: z.literal('artifact:resize'),
  instanceId: artifactInstanceIdSchema,
  height: z.number().int().min(0).max(ARTIFACT_BRIDGE_MAX_RESIZE_HEIGHT),
})
export type ArtifactResize = z.infer<typeof artifactResizeSchema>

export const artifactExportDataSchema = z.strictObject({
  type: z.literal('artifact:export-data'),
  instanceId: artifactInstanceIdSchema,
  mediaType: z.string().trim().min(1).max(128),
  fileName: z.string().trim().min(1).max(255),
  text: z.string().max(ARTIFACT_BRIDGE_MAX_MESSAGE_BYTES),
})
export type ArtifactExportData = z.infer<typeof artifactExportDataSchema>

export const hostSetThemeSchema = z.strictObject({
  type: z.literal('host:set-theme'),
  instanceId: artifactInstanceIdSchema,
  theme: z.enum(['light', 'dark']),
})
export type HostSetTheme = z.infer<typeof hostSetThemeSchema>

export const artifactBridgeMessageSchema = z.union([
  artifactReadySchema,
  artifactResizeSchema,
  artifactExportDataSchema,
  hostSetThemeSchema,
])
export type ArtifactBridgeMessage = z.infer<typeof artifactBridgeMessageSchema>

export const planArtifactListSchema = createListSchema(planArtifactSchema)
export type PlanArtifactList = z.infer<typeof planArtifactListSchema>

export const planArtifactDetailSchema = z.strictObject({
  artifact: planArtifactSchema,
  versions: z.array(planArtifactVersionSchema),
})
export type PlanArtifactDetail = z.infer<typeof planArtifactDetailSchema>

export const planArtifactUploadSessionSchema = z.strictObject({
  sessionId: z.string().min(1),
  fileId: z.string().min(1),
  uploadUrl: z.string().url(),
  uploadBody: z.enum(['raw', 'multipart']),
  method: z.string().min(1),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.number().int().nonnegative(),
})
export type PlanArtifactUploadSession = z.infer<
  typeof planArtifactUploadSessionSchema
>

export const planArtifactErrorCodes = [
  'projects/artifact-not-found',
  'projects/artifact-version-not-found',
  'projects/artifact-revoked',
  'projects/artifact-source-too-large',
  'projects/artifact-upload-failed',
  'projects/artifact-stale-version',
] as const
export type PlanArtifactErrorCode = (typeof planArtifactErrorCodes)[number]
