import { z } from 'zod'
import {
  API_INTRODUCTION_SECTIONS,
  DOCS_SET_KEYS,
  SDK_SETUP_SECTIONS,
  type DocsSetKey,
} from '../docs-templates.js'
import { docsVisibilitySchema } from './docs.js'
import {
  docsContractCoverageCountsSchema,
  docsErrorReferenceEntrySchema,
} from './docs-contract-coverage.js'

/**
 * Publication kinds are the doc set keys (D02): `api-reference`,
 * `sdk-reference`, `error-reference` and the other sets.
 */
export const docsPublicationKindSchema = z.enum(DOCS_SET_KEYS)
export type DocsPublicationKind = DocsSetKey

/** Documentation profiles (D04). `stripe` is the default for 876 projects. */
export const DOCS_PROFILES = ['stripe', 'general'] as const
export const docsProfileSchema = z.enum(DOCS_PROFILES)
export type DocsProfile = z.infer<typeof docsProfileSchema>

/** A publication: a named, typed book of pages inside a project (D02). */
export const docsPublicationSchema = z.object({
  object: z.literal('projects.docs-publication'),
  id: z.string(),
  projectId: z.string(),
  kind: docsPublicationKindSchema,
  title: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  /** The SDK package or API service the publication documents, when one. */
  subjectEntityId: z.string().nullable(),
  visibility: docsVisibilitySchema,
  profile: docsProfileSchema,
  position: z.number().int(),
  /** Active pages in the publication, archived pages excluded. */
  pageCount: z.number().int().nonnegative(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DocsPublication = z.infer<typeof docsPublicationSchema>

/** A publication the policy requires that has no pages yet (D02, D08). */
export const docsMissingPublicationSchema = z.object({
  kind: docsPublicationKindSchema,
  title: z.string(),
  /** Why it is required, for example "The project has 12 API endpoints". */
  reason: z.string(),
})
export type DocsMissingPublication = z.infer<
  typeof docsMissingPublicationSchema
>

export const docsPublicationListSchema = z.object({
  object: z.literal('list'),
  data: z.array(docsPublicationSchema),
  /** Required publications that do not exist or hold no pages yet. */
  missing: z.array(docsMissingPublicationSchema).default([]),
})
export type DocsPublicationList = z.infer<typeof docsPublicationListSchema>

export type DocsPublicationPageNode = {
  id: string
  key: string
  title: string
  unitKind: string | null
  unitKey: string | null
  navigationOrder: number | null
  children: DocsPublicationPageNode[]
}

export const docsPublicationPageNodeSchema: z.ZodType<DocsPublicationPageNode> =
  z.lazy(() =>
    z.object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      unitKind: z.string().nullable(),
      unitKey: z.string().nullable(),
      navigationOrder: z.number().nullable(),
      children: z.array(docsPublicationPageNodeSchema),
    })
  )

/** A publication with its page tree, ordered by navigation order then key. */
/** One introduction section of an API reference publication (D04). */
export const docsApiIntroductionSectionSchema = z.object({
  key: z.enum(
    API_INTRODUCTION_SECTIONS.map((section) => section.key) as [
      (typeof API_INTRODUCTION_SECTIONS)[number]['key'],
      ...(typeof API_INTRODUCTION_SECTIONS)[number]['key'][],
    ]
  ),
  title: z.string(),
  status: z.enum(['documented', 'not-documented', 'not-supported']),
  facts: z.array(z.string()),
  /** A written page in the publication for this section, when there is one. */
  pageKey: z.string().nullable().optional(),
})
export type DocsApiIntroductionSection = z.infer<
  typeof docsApiIntroductionSectionSchema
>

/** One set-up section of an SDK reference publication (D05). */
export const docsSdkSetupSectionSchema = z.object({
  key: z.enum(
    SDK_SETUP_SECTIONS.map((section) => section.key) as [
      (typeof SDK_SETUP_SECTIONS)[number]['key'],
      ...(typeof SDK_SETUP_SECTIONS)[number]['key'][],
    ]
  ),
  title: z.string(),
  status: z.enum(['documented', 'not-documented', 'not-supported']),
  facts: z.array(z.string()),
  pageKey: z.string().nullable().optional(),
})
export type DocsSdkSetupSection = z.infer<typeof docsSdkSetupSectionSchema>

export const docsPublicationDetailSchema = docsPublicationSchema.extend({
  pages: z.array(docsPublicationPageNodeSchema),
  /** API reference only: introduction sections from policy and discovery. */
  introduction: z.array(docsApiIntroductionSectionSchema).optional(),
  /** Coverage of the contracts this publication documents (D11). */
  coverage: docsContractCoverageCountsSchema.optional(),
  /** Error reference only: every error code, with where it is raised (D05). */
  errors: z.array(docsErrorReferenceEntrySchema).optional(),
  /** SDK reference only: set-up sections from discovery (D05). */
  setup: z.array(docsSdkSetupSectionSchema).optional(),
  /**
   * SDK reference only: endpoints no SDK method implements and no exclusion
   * reason covers, shown as "No SDK method".
   */
  uncoveredEndpoints: z
    .array(
      z.object({
        entityKey: z.string(),
        method: z.string().nullable(),
        path: z.string().nullable(),
        pageKey: z.string().nullable(),
      })
    )
    .optional(),
})
export type DocsPublicationDetail = z.infer<typeof docsPublicationDetailSchema>

/** Provisioning is idempotent on project, kind and subject entity (D02). */
export const docsProvisionPublicationInputSchema = z.strictObject({
  kind: docsPublicationKindSchema,
  subjectEntityId: z.string().min(1).max(200).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
})
export type DocsProvisionPublicationInput = z.infer<
  typeof docsProvisionPublicationInputSchema
>

/** The contract kind that makes each reference publication required (D02). */
export const DOCS_REQUIRED_PUBLICATION_SOURCES = [
  { kind: 'api-reference', entityKind: 'api-endpoint', noun: 'API endpoints' },
  { kind: 'sdk-reference', entityKind: 'sdk-method', noun: 'SDK methods' },
  { kind: 'error-reference', entityKind: 'error', noun: 'error codes' },
] as const

/**
 * Publications a policy requires: a reference publication for each contract
 * kind the project has, when enforcement is required or strict, and an
 * overview when the scope is `all`.
 */
export function requiredPublicationKinds(
  policy: { enforcement: string; scope: string },
  entityCounts: Readonly<Record<string, number>>
): { kind: DocsPublicationKind; reason: string }[] {
  if (policy.enforcement !== 'required' && policy.enforcement !== 'strict')
    return []
  const out: { kind: DocsPublicationKind; reason: string }[] = []
  for (const source of DOCS_REQUIRED_PUBLICATION_SOURCES) {
    const count = entityCounts[source.entityKind] ?? 0
    if (count > 0)
      out.push({
        kind: source.kind,
        reason: `The project has ${count} ${source.noun}.`,
      })
  }
  if (policy.scope === 'all')
    out.unshift({
      kind: 'overview',
      reason: 'The documentation policy covers all documentation.',
    })
  return out
}
