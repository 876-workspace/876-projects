import { z } from 'zod'

/**
 * Coverage of discovered contracts (D11), counted from entities: each
 * endpoint, SDK method, SDK resource, type and error code is one item, and
 * only a page bound to that item (or, for an error, its annotation) covers
 * it. An overview page never counts for the entities below it.
 */
export const DOCS_CONTRACT_COVERAGE_STATES = [
  'missing',
  'partial',
  'current',
  'outdated',
  'unverified',
  'excluded',
] as const
export const docsContractCoverageStateSchema = z.enum(
  DOCS_CONTRACT_COVERAGE_STATES
)
export type DocsContractCoverageState = z.infer<
  typeof docsContractCoverageStateSchema
>

export const DOCS_COVERED_CONTRACT_KINDS = [
  'api-endpoint',
  'sdk-resource',
  'sdk-method',
  'type',
  'error',
] as const
export type DocsCoveredContractKind =
  (typeof DOCS_COVERED_CONTRACT_KINDS)[number]

/** The publication kind each contract kind is documented in (D02). */
export const CONTRACT_KIND_PUBLICATION = {
  'api-endpoint': 'api-reference',
  'sdk-resource': 'sdk-reference',
  'sdk-method': 'sdk-reference',
  type: 'sdk-reference',
  error: 'error-reference',
} as const satisfies Record<DocsCoveredContractKind, string>

/** The facts the state of one contract item is read from. */
export interface ContractCoverageInput {
  kind: DocsCoveredContractKind
  /** A reason recorded for leaving the item undocumented. */
  exclusion: string | null
  page: {
    archived: boolean
    published: boolean
    possiblyStale: boolean
    /** Unit status `stub` or an outline depth. */
    thin: boolean
  } | null
  /** Error codes only: the stored annotation. */
  annotation: {
    published: boolean
    draft: boolean
    /** How many of meaning, trigger and recovery are written. */
    fields: number
  } | null
}

/**
 * The coverage state of one contract item: excluded when a reason is
 * recorded; for a page, outdated when a section may be stale, unverified
 * until published, partial when thin, otherwise current; for an error code
 * without a page, its annotation decides; missing otherwise.
 */
export function contractCoverageState(
  input: ContractCoverageInput
): DocsContractCoverageState {
  if (input.exclusion) return 'excluded'
  const page = input.page && !input.page.archived ? input.page : null
  if (page) {
    if (page.possiblyStale) return 'outdated'
    if (!page.published) return 'unverified'
    return page.thin ? 'partial' : 'current'
  }
  const annotation = input.kind === 'error' ? input.annotation : null
  if (annotation) {
    if (annotation.published)
      return annotation.fields >= 3
        ? 'current'
        : annotation.fields > 0
          ? 'partial'
          : 'missing'
    if (annotation.draft) return 'unverified'
  }
  return 'missing'
}

export const docsContractCoverageCountsSchema = z.record(
  docsContractCoverageStateSchema,
  z.number().int().nonnegative()
)
export type DocsContractCoverageCounts = z.infer<
  typeof docsContractCoverageCountsSchema
>

export function emptyCoverageCounts(): DocsContractCoverageCounts {
  return Object.fromEntries(
    DOCS_CONTRACT_COVERAGE_STATES.map((state) => [state, 0])
  ) as DocsContractCoverageCounts
}

export const docsContractCoverageEntrySchema = z.object({
  entityKey: z.string(),
  name: z.string(),
  kind: z.enum(DOCS_COVERED_CONTRACT_KINDS),
  publication: z.string(),
  resource: z.string().nullable(),
  state: docsContractCoverageStateSchema,
  pageKey: z.string().nullable(),
})
export type DocsContractCoverageEntry = z.infer<
  typeof docsContractCoverageEntrySchema
>

/** The saved coverage views (D11), each a fixed filter on the entries. */
export const DOCS_COVERAGE_VIEWS = [
  {
    key: 'undocumented-endpoints',
    label: 'Undocumented endpoints',
    kinds: ['api-endpoint'],
    states: ['missing'],
  },
  {
    key: 'undocumented-sdk-methods',
    label: 'Undocumented SDK methods',
    kinds: ['sdk-method'],
    states: ['missing'],
  },
  {
    key: 'outdated-pages',
    label: 'Outdated pages',
    kinds: [],
    states: ['outdated'],
  },
  {
    key: 'missing-error-references',
    label: 'Missing error references',
    kinds: ['error'],
    states: ['missing', 'partial'],
  },
  {
    key: 'awaiting-publication',
    label: 'Awaiting publication',
    kinds: [],
    states: ['unverified'],
  },
] as const satisfies readonly {
  key: string
  label: string
  kinds: readonly DocsCoveredContractKind[]
  states: readonly DocsContractCoverageState[]
}[]
export type DocsCoverageViewKey = (typeof DOCS_COVERAGE_VIEWS)[number]['key']
export const docsCoverageViewKeySchema = z.enum(
  DOCS_COVERAGE_VIEWS.map((view) => view.key) as [
    DocsCoverageViewKey,
    ...DocsCoverageViewKey[],
  ]
)

export const docsContractCoverageQuerySchema = z.strictObject({
  view: docsCoverageViewKeySchema.optional(),
  publication: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(DOCS_COVERED_CONTRACT_KINDS).optional(),
  state: docsContractCoverageStateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
})
export type DocsContractCoverageQuery = z.infer<
  typeof docsContractCoverageQuerySchema
>

export const docsContractCoverageSchema = z.object({
  object: z.literal('projects.docs-contract-coverage'),
  totals: docsContractCoverageCountsSchema,
  byPublication: z.array(
    z.object({
      publication: z.string(),
      counts: docsContractCoverageCountsSchema,
    })
  ),
  byKind: z.array(
    z.object({
      kind: z.enum(DOCS_COVERED_CONTRACT_KINDS),
      counts: docsContractCoverageCountsSchema,
    })
  ),
  byResource: z.array(
    z.object({
      publication: z.string(),
      resource: z.string(),
      counts: docsContractCoverageCountsSchema,
    })
  ),
  entries: z.array(docsContractCoverageEntrySchema),
  hasMore: z.boolean(),
})
export type DocsContractCoverage = z.infer<typeof docsContractCoverageSchema>

/** One error code of the error reference (D05), with where it is raised. */
export const docsErrorReferenceEntrySchema = z.object({
  code: z.string(),
  domain: z.string().nullable(),
  /** The container that owns the code, such as `apps/api`. */
  service: z.string(),
  status: z.number().int().nullable(),
  category: z.string().nullable(),
  retryable: z.boolean().nullable(),
  message: z.string().nullable(),
  /** The exported error class that carries the code, when discovery found one. */
  sdkName: z.string().nullable(),
  annotation: z
    .object({
      meaning: z.string().nullable(),
      trigger: z.string().nullable(),
      recovery: z.string().nullable(),
      notes: z.string().nullable(),
    })
    .nullable(),
  state: docsContractCoverageStateSchema,
  endpoints: z.array(
    z.object({
      entityKey: z.string(),
      method: z.string().nullable(),
      path: z.string().nullable(),
      pageKey: z.string().nullable(),
    })
  ),
  sdkMethods: z.array(
    z.object({
      entityKey: z.string(),
      name: z.string(),
      pageKey: z.string().nullable(),
    })
  ),
})
export type DocsErrorReferenceEntry = z.infer<
  typeof docsErrorReferenceEntrySchema
>
