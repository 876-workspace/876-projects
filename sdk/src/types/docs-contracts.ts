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
  warnings: z.array(z.string()),
})
export type DocsDiscoveryResult = z.infer<typeof docsDiscoveryResultSchema>
