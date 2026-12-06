import { z } from 'zod'
import { normalizeRepositoryPath } from './software-path.js'

export const repositoryRootPathSchema = z
  .string()
  .max(500)
  .superRefine((path, context) => {
    if (!path) return
    try {
      normalizeRepositoryPath(path)
    } catch {
      context.addIssue({
        code: 'custom',
        message: 'Use a repository-relative directory without traversal.',
      })
    }
  })

export const projectTypeSchema = z.enum([
  'application',
  'service',
  'library',
  'website',
  'infrastructure',
  'documentation',
  'other',
])
const projectIconFallbackSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('icon'),
    key: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/)
      .max(80),
  }),
  z.strictObject({ kind: z.literal('initials') }),
])
export const projectIconSchema = z.discriminatedUnion('kind', [
  ...projectIconFallbackSchema.options,
  z.strictObject({
    kind: z.literal('image'),
    url: z.string(),
    alt: z.string(),
    fallback: projectIconFallbackSchema,
  }),
])
export const projectIdentitySchema = z.strictObject({
  projectType: projectTypeSchema,
  icon: projectIconSchema,
  source: z.enum(['manual', 'framework', 'language', 'type', 'initials']),
  confidence: z.number().min(0).max(1),
  techs: z.array(z.string().min(1).max(80)).max(30),
  detectorVersion: z.string().max(80).nullable(),
  detectedAt: z.number().int().nonnegative().nullable(),
  observedRevision: z.string().max(200).nullable(),
  manualOverride: z.boolean(),
})
export const manualProjectIdentitySchema = z.strictObject({
  projectType: projectTypeSchema,
  iconKey: z
    .enum([
      'layers',
      'app-window',
      'server',
      'package',
      'globe',
      'network',
      'book-open',
    ])
    .nullable(),
})
const imageFileIdSchema = z.string().startsWith('file_')
export const storedProjectIdentitySchema = z.union([
  manualProjectIdentitySchema.extend({
    imageFileId: imageFileIdSchema.optional(),
  }),
  z.strictObject({ imageFileId: imageFileIdSchema }),
])
export type StoredProjectIdentity = z.infer<typeof storedProjectIdentitySchema>

export const PROJECT_LOGO_MAX_BYTES = 256 * 1024
export const PROJECT_LOGO_CSP = "default-src 'none'; style-src 'unsafe-inline'"
export const projectLogoContentTypeSchema = z.enum(
  ['image/png', 'image/webp', 'image/svg+xml'],
  { error: 'Choose a PNG, WebP or SVG image.' }
)
export const projectLogoUploadSchema = z.strictObject({
  contentType: projectLogoContentTypeSchema,
  base64: z
    .base64()
    .min(1, 'Choose a non-empty image.')
    .max(
      Math.ceil(PROJECT_LOGO_MAX_BYTES / 3) * 4,
      'Project logos must be 256 KB or smaller.'
    ),
})
export type ProjectLogoUpload = z.infer<typeof projectLogoUploadSchema>

export function projectLogoPath(projectId: string, fileId: string): string {
  return `/projects/${encodeURIComponent(projectId)}/logo/${encodeURIComponent(fileId)}`
}
export type ProjectIcon = z.infer<typeof projectIconSchema>
export type ProjectIdentity = z.infer<typeof projectIdentitySchema>
export type ManualProjectIdentity = z.infer<typeof manualProjectIdentitySchema>

export const projectIdentityObservationSchema = z.strictObject({
  packageIdentity: z.string().max(300).optional(),
  rootPath: repositoryRootPathSchema.default(''),
  observedRevision: z.string().min(1).max(200).nullable(),
  manifests: z
    .array(
      z.strictObject({
        path: repositoryRootPathSchema.refine((path) => path.length > 0),
        dependencies: z.array(z.string().min(1).max(100)).max(200),
        language: z.string().max(80).nullable(),
        publicExports: z.array(z.string().max(200)).max(50).optional(),
        binNames: z.array(z.string().max(200)).max(30).optional(),
      })
    )
    .max(30),
  entityKinds: z.array(z.string().max(80)).max(100),
})
export type ProjectIdentityObservation = z.infer<
  typeof projectIdentityObservationSchema
>
export const projectIdentityBackfillInputSchema = z.strictObject({
  limit: z.number().int().min(1).max(100).default(100),
  startingAfter: z.string().min(1).optional(),
  apply: z.boolean().default(false),
})
export const projectIdentityBackfillResultSchema = z.strictObject({
  object: z.literal('project-identity-backfill'),
  updated: z.number().int(),
  wouldUpdate: z.number().int(),
  unchanged: z.number().int(),
  skipped: z.number().int(),
  nextCursor: z.string().nullable(),
})
export type ProjectIdentityBackfillInput = z.input<
  typeof projectIdentityBackfillInputSchema
>

export function classifyProjectIdentity(
  observation: ProjectIdentityObservation,
  detectedAt: number
): ProjectIdentity {
  const root = observation.rootPath.replace(/^\/+|\/+$/g, '')
  const manifests = observation.manifests
    .filter(
      (manifest) =>
        !manifest.path.split('/').includes('..') &&
        !manifest.path.startsWith('/') &&
        (!root || manifest.path.startsWith(`${root}/`))
    )
    .sort(
      (a, b) =>
        a.path.split('/').length - b.path.split('/').length ||
        a.path.localeCompare(b.path)
    )
  const first = manifests[0]
  const rootManifests = first
    ? manifests.filter(
        (manifest) =>
          manifest.path.split('/').length === first.path.split('/').length
      )
    : []
  const deps = new Set(
    rootManifests.flatMap((manifest) => manifest.dependencies)
  )
  const techs = [
    ...new Set(
      rootManifests.flatMap((manifest) => [
        ...manifest.dependencies.filter((dependency) =>
          [
            'next',
            'react',
            'express',
            'fastify',
            'vue',
            'svelte',
            'astro',
            'typescript',
          ].includes(dependency)
        ),
        ...(manifest.language ? [manifest.language] : []),
      ])
    ),
  ]
    .sort()
    .slice(0, 30)
  const website = deps.has('astro')
  const application =
    deps.has('next') ||
    deps.has('react') ||
    deps.has('vue') ||
    deps.has('svelte')
  const service = ['express', 'fastify', 'fastapi', 'django', 'flask'].some(
    (dependency) => deps.has(dependency)
  )
  const entityType = observation.entityKinds.includes('application')
    ? 'application'
    : observation.entityKinds.includes('service')
      ? 'service'
      : null
  const projectType = website
    ? 'website'
    : application
      ? 'application'
      : service
        ? 'service'
        : (entityType ?? 'other')
  const key = {
    application: 'app-window',
    service: 'server',
    website: 'globe',
    other: null,
  }[projectType]
  return {
    projectType,
    icon: key ? { kind: 'icon', key } : { kind: 'initials' },
    source:
      application || service || website
        ? 'framework'
        : entityType
          ? 'type'
          : 'initials',
    confidence: application || service || website ? 0.9 : entityType ? 0.7 : 0,
    techs,
    detectorVersion: 'manifest-signals',
    detectedAt,
    observedRevision: observation.observedRevision,
    manualOverride: false,
  }
}

export function resolveProjectIdentity(
  stored: StoredProjectIdentity | null,
  detected: ProjectIdentity | null,
  project?: { id: string; name: string }
): ProjectIdentity {
  const manual = stored && 'projectType' in stored ? stored : null
  const identity = resolveProjectAppearance(manual, detected)
  if (!stored?.imageFileId || !project) return identity
  return {
    ...identity,
    icon: {
      kind: 'image',
      url: `/api${projectLogoPath(project.id, stored.imageFileId)}`,
      alt: project.name,
      fallback:
        identity.icon.kind === 'image' ? identity.icon.fallback : identity.icon,
    },
    source: 'manual',
    manualOverride: true,
  }
}

function resolveProjectAppearance(
  manual: ManualProjectIdentity | null,
  detected: ProjectIdentity | null
): ProjectIdentity {
  if (manual)
    return {
      projectType: manual.projectType,
      icon: manual.iconKey
        ? { kind: 'icon', key: manual.iconKey }
        : { kind: 'initials' },
      source: 'manual',
      confidence: 1,
      techs: detected?.techs ?? [],
      detectorVersion: detected?.detectorVersion ?? null,
      detectedAt: detected?.detectedAt ?? null,
      observedRevision: detected?.observedRevision ?? null,
      manualOverride: true,
    }
  return (
    detected ?? {
      projectType: 'other',
      icon: { kind: 'initials' },
      source: 'initials',
      confidence: 0,
      techs: [],
      detectorVersion: null,
      detectedAt: null,
      observedRevision: null,
      manualOverride: false,
    }
  )
}

export function projectInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => Array.from(word)[0].toUpperCase())
      .join('') || '?'
  )
}
