import { z } from 'zod'
import { CONTRACT_ENTITY_KINDS } from './software.js'

/** Kinds a discovery batch may hold: the contract kinds plus the API Resource that groups endpoints. */
export const DOCS_CONTRACT_BATCH_KINDS = [
  ...CONTRACT_ENTITY_KINDS,
  'api-resource',
] as const
export type DocsContractBatchKind = (typeof DOCS_CONTRACT_BATCH_KINDS)[number]

const key = z.string().min(1).max(1024)
const repositoryPath = z.string().min(1).max(1024)

/** One public contract a discovery adapter found in source (D05, D06). */
export const docsContractEntitySchema = z.strictObject({
  key,
  kind: z.enum(DOCS_CONTRACT_BATCH_KINDS),
  name: z.string().min(1).max(500),
  adapter: z.string().min(1).max(80),
  /** The package or service directory the contract belongs to, `.` for the root. */
  container: repositoryPath,
  symbol: z.strictObject({
    path: repositoryPath,
    name: z.string().min(1).max(500),
    kind: z.string().max(80).nullable().optional(),
    language: z.string().max(40).nullable().optional(),
  }),
  fingerprint: z.string().min(1).max(300),
  fingerprintType: z.string().max(80).nullable().optional(),
  parentKey: key.nullable().optional(),
  relations: z
    .array(
      z.strictObject({
        type: z.enum(['implements', 'raises', 'uses-type']),
        toKey: key,
      })
    )
    .max(200)
    .optional(),
  /** What a reader shows: signature, parameters, method and path, middleware. */
  details: z.record(z.string(), z.unknown()).optional(),
})
export type DocsContractEntity = z.infer<typeof docsContractEntitySchema>

export const MAX_DOCS_CONTRACT_BATCH = 5000

/** One discovery run, posted after its snapshots. */
export const docsContractsInputSchema = z.strictObject({
  /** The linked repository; may be left out when the Project links exactly one. */
  repositoryId: z.string().min(1).max(200).optional(),
  commit: z.string().min(1).max(200),
  /**
   * The containers this run covered. Contracts in other containers are kept;
   * leave it out for a run over the whole repository.
   */
  containers: z.array(repositoryPath).max(500).optional(),
  entities: z.array(docsContractEntitySchema).max(MAX_DOCS_CONTRACT_BATCH),
})
export type DocsContractsInput = z.infer<typeof docsContractsInputSchema>

export const docsContractsResultSchema = z.object({
  object: z.literal('projects.docs-contracts'),
  repositoryId: z.string(),
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  restored: z.number().int().nonnegative(),
  relations: z.number().int().nonnegative(),
  rejected: z.array(z.strictObject({ key: z.string(), reason: z.string() })),
})
export type DocsContractsResult = z.infer<typeof docsContractsResultSchema>

/** What `pnpm docs:discover` and the discovery runner return. */
export const docsDiscoveryResultSchema = z.strictObject({
  object: z.literal('projects.docs-discovery'),
  adapters: z.array(z.string()),
  packages: z.array(
    z.strictObject({
      path: repositoryPath,
      name: z.string().nullable(),
      sdk: z.boolean(),
      reason: z.string(),
    })
  ),
  containers: z.array(repositoryPath),
  entities: z.array(docsContractEntitySchema),
  unmatched: z.strictObject({
    methods: z.array(z.string()),
    endpoints: z.array(z.string()),
  }),
  counts: z.record(z.string(), z.number().int().nonnegative()),
  /** Error codes this repository uses but another project owns (D11). */
  references: z
    .array(
      z.strictObject({
        code: z.string(),
        path: repositoryPath,
        from: key.nullable(),
      })
    )
    .default([]),
  warnings: z.array(z.string()),
})
export type DocsDiscoveryResult = z.infer<typeof docsDiscoveryResultSchema>

/** How a caller should think about an error, from its status and code (D11). */
export const ERROR_CATEGORIES = [
  'authentication',
  'authorization',
  'validation',
  'not-found',
  'conflict',
  'rate-limit',
  'business-rule',
  'payment',
  'provider',
  'network',
  'timeout',
  'service-unavailable',
  'internal',
  'unknown',
] as const
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number]

const CODE_HINTS: readonly [RegExp, ErrorCategory][] = [
  [/rate[-_]?limit|too[-_]many/, 'rate-limit'],
  [/payment|card[-_]|billing|insufficient[-_]funds/, 'payment'],
  [/timeout|timed[-_]out/, 'timeout'],
  [/network|connection[-_]/, 'network'],
  [/provider|upstream|stripe|gateway/, 'provider'],
  [/unavailable|maintenance/, 'service-unavailable'],
  [
    /unauthori[sz]ed|unauthenticated|token|session|credential|sign[-_]?in/,
    'authentication',
  ],
  [/forbidden|permission|not[-_]allowed|denied|access/, 'authorization'],
  [/not[-_]found|missing|unknown[-_]/, 'not-found'],
  [/conflict|already|duplicate|exists|changed/, 'conflict'],
  [/invalid|validation|required|malformed|too[-_]long|format/, 'validation'],
]

export function errorCategory(
  status: number | null,
  code: string
): ErrorCategory {
  const name = code.toLowerCase().slice(code.indexOf('/') + 1)
  const hinted = CODE_HINTS.find(([pattern]) => pattern.test(name))?.[1]
  switch (status) {
    case 400:
      return hinted && hinted !== 'not-found' ? hinted : 'validation'
    case 401:
      return 'authentication'
    case 402:
      return 'payment'
    case 403:
      return 'authorization'
    case 404:
      return 'not-found'
    case 408:
      return 'timeout'
    case 409:
      return 'conflict'
    case 422:
      return hinted === 'validation' ? 'validation' : 'business-rule'
    case 429:
      return 'rate-limit'
    case 502:
      return 'provider'
    case 503:
      return 'service-unavailable'
    case 504:
      return 'timeout'
  }
  if (hinted) return hinted
  if (status !== null && status >= 500) return 'internal'
  if (status !== null && status >= 400) return 'validation'
  return 'unknown'
}

/** Whether repeating the request can succeed: explicit when the source says so. */
export function errorRetryable(
  status: number | null,
  explicit: boolean | null
): boolean | null {
  if (explicit !== null) return explicit
  if (status === null) return null
  if ([408, 429, 502, 503, 504].includes(status)) return true
  return status >= 400 && status < 500 ? false : null
}
