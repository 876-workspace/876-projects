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
export const projectIconSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('icon'),
    key: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/)
      .max(80),
  }),
  z.strictObject({ kind: z.literal('initials') }),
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
