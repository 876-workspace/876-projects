import { z } from 'zod'
import {
  behaviourChangeSchema,
  softwareStatementSchema,
  unexpectedBehaviourChangeSchema,
} from './knowledge.js'
const reconcileContractSchema = z.strictObject({
  path: z.string().min(1).max(1024),
  type: z.string().min(1).max(120),
  fingerprint: z.string().min(1).max(300),
  identity: z.string().min(1).max(300).optional(),
})
const reconcileHintSchema = z.strictObject({
  path: z.string().min(1).max(1024),
  note: z.string().min(1).max(2000),
})

export const SOFTWARE_ENTITY_KINDS = [
  'system',
  'capability',
  'setting',
  'lifecycle',
  'application',
  'area',
  'subsystem',
  'feature',
  'module',
  'component',
  'service',
  'api-resource',
  'data-model',
  'workflow',
  'business-rule',
  'worker',
  'ui-surface',
  'integration',
  'package',
  'api-endpoint',
  'sdk',
  'sdk-resource',
  'sdk-method',
  'type',
  'error',
] as const
export type SoftwareEntityKind = (typeof SOFTWARE_ENTITY_KINDS)[number]
export type SoftwareProfile = (typeof SOFTWARE_PROFILES)[number]

export const SOFTWARE_RELATION_TYPES = [
  'depends-on',
  'uses',
  'calls',
  'exposes',
  'consumes',
  'owns-data',
  'reads-from',
  'writes-to',
  'integrates-with',
  'related',
  'contains',
  'implements',
  'configures',
  'authorizes',
  'triggers',
  'handles',
  'verifies',
  'documents',
  'replaces',
  'raises',
  'uses-type',
] as const
export const SOFTWARE_RELATION_CONFIDENCES = ['confirmed', 'inferred'] as const
export const softwareRelationConfidenceSchema = z.enum(
  SOFTWARE_RELATION_CONFIDENCES
)
export type SoftwareRelationType = (typeof SOFTWARE_RELATION_TYPES)[number]

/** Entity kinds a contract adapter produces from source, one per public contract (D05). */
export const CONTRACT_ENTITY_KINDS = [
  'api-endpoint',
  'sdk',
  'sdk-resource',
  'sdk-method',
  'type',
  'error',
] as const satisfies readonly SoftwareEntityKind[]
export type ContractEntityKind = (typeof CONTRACT_ENTITY_KINDS)[number]
export function isContractEntityKind(kind: string): kind is ContractEntityKind {
  return (CONTRACT_ENTITY_KINDS as readonly string[]).includes(kind)
}

/** The kinds each contract relation may join, as from kinds and to kinds. */
export const CONTRACT_RELATION_KIND_PAIRS = {
  implements: { from: ['sdk-method'], to: ['api-endpoint'] },
  raises: { from: ['api-endpoint', 'sdk-method'], to: ['error'] },
  'uses-type': { from: ['api-endpoint', 'sdk-method'], to: ['type'] },
} as const satisfies Partial<
  Record<
    SoftwareRelationType,
    {
      from: readonly SoftwareEntityKind[]
      to: readonly SoftwareEntityKind[]
    }
  >
>

/**
 * Whether a relation may join entities of these kinds. `raises` and
 * `uses-type` only exist between contract kinds; `implements` is checked
 * only when its source is a contract entity, so older `implements`
 * relations between other kinds stay valid. Other types are not checked.
 */
export function relationKindsAllowed(
  type: string,
  fromKind: string,
  toKind: string
): boolean {
  if (type === 'implements' && !isContractEntityKind(fromKind)) return true
  const pair = (
    CONTRACT_RELATION_KIND_PAIRS as Record<
      string,
      { from: readonly string[]; to: readonly string[] }
    >
  )[type]
  if (!pair) return true
  return pair.from.includes(fromKind) && pair.to.includes(toKind)
}

export const SOFTWARE_BINDING_KINDS = [
  'path',
  'symbol',
  'http-route',
  'database-object',
  'event',
  'queue',
  'package',
  'deployment-unit',
] as const

export const SOFTWARE_PROFILES = [
  'business-rule',
  'product-feature',
  'ui-surface',
  'http-api',
  'sdk-library',
  'cli',
  'data-model',
  'service-runtime',
  'workflow',
  'worker-job',
  'tool-contract',
  'config',
  'generic',
] as const

export const softwareEntityKindSchema = z.enum(SOFTWARE_ENTITY_KINDS)
export const softwareRelationTypeSchema = z.enum(SOFTWARE_RELATION_TYPES)
export const softwareBindingKindSchema = z.enum(SOFTWARE_BINDING_KINDS)
export const softwareProfileSchema = z.enum(SOFTWARE_PROFILES)
export const softwareLifecycleSchema = z.enum([
  'planned',
  'active',
  'deprecated',
  'removed',
])
export const softwareDocDepthSchema = z.enum(['stub', 'outline', 'documented'])
export const softwareReviewStateSchema = z.enum(['proposed', 'accepted'])
export const softwareEvidenceSourceSchema = z.enum([
  'human',
  'repository',
  'generated',
  'external',
  'issue',
  'agent-inference',
])
export const softwareConfidenceSchema = z.enum(['high', 'medium', 'low'])
export const softwareVerificationStateSchema = z.enum([
  'inferred',
  'observed',
  'confirmed',
])
export const softwareFreshnessSchema = z.enum([
  'unverified',
  'current',
  'possibly-stale',
  'needs-review',
  'unavailable',
])
export const softwareBindingRoleSchema = z.enum([
  'entry-point',
  'implementation',
  'contract',
  'test',
  'config',
  'example',
  'implements',
  'enforces',
  'tests',
])
/** What a binding can describe: an entity, or a statement, example or lifecycle transition under it. */
export const SOFTWARE_BINDING_OWNER_TYPES = [
  'software-entity',
  'statement',
  'example',
  'transition',
] as const
export const softwareBindingOwnerTypeSchema = z.enum(
  SOFTWARE_BINDING_OWNER_TYPES
)
export const softwareLinkRoleSchema = z.enum([
  'primary',
  'affects',
  'implements',
  'documents',
  'migrates',
  'deprecates',
  'touched',
  'planned',
])
export const softwareLinkSubjectSchema = z.enum([
  'issue',
  'run',
  'goal',
  'docs-page',
  'decision',
  'report',
])

export const softwareEntitySchema = z.strictObject({
  object: z.literal('projects.software-entity'),
  id: z.string(),
  projectId: z.string(),
  key: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  kind: softwareEntityKindSchema,
  profile: softwareProfileSchema,
  summary: z.string().nullable(),
  lifecycle: softwareLifecycleSchema,
  docDepth: softwareDocDepthSchema,
  reviewState: softwareReviewStateSchema,
  origin: z.enum(['manual', 'agent', 'import', 'seed']),
  evidenceSource: softwareEvidenceSourceSchema,
  confidence: softwareConfidenceSchema,
  verificationState: softwareVerificationStateSchema,
  parentEntityId: z.string().nullable(),
  docPageId: z.string().nullable(),
  attributes: z.record(z.string(), z.unknown()).nullable(),
  clientVisible: z.boolean(),
  revision: z.number().int().positive(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const softwareEntityListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(softwareEntitySchema),
  has_more: z.boolean(),
  total_count: z.number().int().nullable(),
  url: z.string(),
})

export const softwareEntityDetailSchema = z.object({
  entity: softwareEntitySchema,
  relations: z.array(
    z.object({
      id: z.string(),
      fromEntityId: z.string(),
      toEntityId: z.string(),
      type: softwareRelationTypeSchema,
      note: z.string().nullable(),
      relatedEntity: z.object({
        id: z.string(),
        key: z.string(),
        name: z.string(),
      }),
      otherProject: z
        .object({ id: z.string(), key: z.string(), name: z.string() })
        .nullable(),
      createdAt: z.number(),
    })
  ),
  links: z.array(
    z.object({
      id: z.string(),
      subjectType: softwareLinkSubjectSchema,
      subjectId: z.string(),
      relation: softwareLinkRoleSchema,
      verificationState: z.enum(['inferred', 'confirmed']),
      title: z.string().nullable(),
      createdAt: z.number(),
    })
  ),
  docs: z.array(
    z.object({ id: z.string(), key: z.string(), title: z.string() })
  ),
  bindings: z.array(
    z.object({
      id: z.string(),
      ownerType: softwareBindingOwnerTypeSchema.optional(),
      ownerId: z.string().optional(),
      role: softwareBindingRoleSchema,
      label: z.string().nullable(),
      rangeStart: z.number().nullable(),
      rangeEnd: z.number().nullable(),
      observedRevision: z.string().nullable(),
      verifiedAt: z.number().nullable(),
      verifiedByKind: z.string().nullable(),
      freshness: softwareFreshnessSchema,
      freshnessReason: z.string().nullable(),
      source: z
        .object({
          provider: z.enum(['github', 'gitlab', 'bitbucket', 'generic-git']),
          permalink: z.string().nullable(),
          branchUrl: z.string().nullable(),
          copyPath: z.string(),
        })
        .nullable(),
      binding: z.object({
        id: z.string(),
        repositoryId: z.string().nullable(),
        kind: softwareBindingKindSchema,
        locator: z.string(),
        symbolName: z.string().nullable(),
        symbolKind: z.string().nullable(),
        language: z.string().nullable(),
      }),
    })
  ),
})

export const softwareEntityKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
  .max(100)

export const softwareEntityInputSchema = z.strictObject({
  key: softwareEntityKeySchema,
  name: z.string().trim().min(1).max(160),
  aliases: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
  kind: softwareEntityKindSchema,
  profile: softwareProfileSchema.default('generic'),
  summary: z.string().trim().max(600).nullable().optional(),
  lifecycle: softwareLifecycleSchema.default('active'),
  docDepth: softwareDocDepthSchema.default('stub'),
  reviewState: softwareReviewStateSchema.optional(),
  evidenceSource: softwareEvidenceSourceSchema.default('agent-inference'),
  confidence: softwareConfidenceSchema.default('low'),
  verificationState: softwareVerificationStateSchema.default('inferred'),
  parentEntityId: z.string().nullable().optional(),
  docPageId: z.string().nullable().optional(),
  attributes: z.record(z.string(), z.unknown()).nullable().optional(),
  clientVisible: z.boolean().default(false),
  expectedRevision: z.number().int().positive().optional(),
})

export const softwareRelationInputSchema = z.strictObject({
  toEntityId: z.string(),
  toProject: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Project ID or key that owns the target entity, when it is not this Project. You must be able to read that Project.'
    ),
  type: softwareRelationTypeSchema,
  confidence: softwareRelationConfidenceSchema.optional(),
  note: z.string().max(500).nullable().optional(),
})

export const softwareBindingInputSchema = z.strictObject({
  /** Bind code to a statement, example or lifecycle transition under the entity instead of the entity itself. */
  owner: z
    .strictObject({
      type: z.enum(['statement', 'example', 'transition']),
      id: z.string().trim().min(1).max(200),
    })
    .optional(),
  repositoryId: z.string().nullable().optional(),
  kind: softwareBindingKindSchema,
  locator: z.string().trim().min(1).max(1024),
  symbolName: z.string().trim().min(1).max(300).nullable().optional(),
  symbolKind: z.string().trim().min(1).max(100).nullable().optional(),
  language: z.string().trim().min(1).max(80).nullable().optional(),
  role: softwareBindingRoleSchema,
  label: z.string().trim().max(300).nullable().optional(),
  observedRevision: z
    .string()
    .regex(/^[0-9a-f]{40,64}$/)
    .nullable()
    .optional(),
  observedContentHash: z
    .string()
    .regex(/^[0-9a-f]{40,64}$/)
    .nullable()
    .optional(),
  rangeStart: z.number().int().positive().nullable().optional(),
  rangeEnd: z.number().int().positive().nullable().optional(),
  evidenceSource: softwareEvidenceSourceSchema.default('agent-inference'),
  confidence: softwareConfidenceSchema.default('low'),
  verificationState: softwareVerificationStateSchema.default('inferred'),
})

export const softwareWorkLinkInputSchema = z.strictObject({
  subjectType: softwareLinkSubjectSchema,
  subjectId: z.string(),
  relation: softwareLinkRoleSchema,
})

export const softwareReviewInputSchema = z
  .strictObject({
    expectedRevision: z.number().int().positive(),
    name: z.string().trim().min(1).max(160).optional(),
    accept: z.boolean().optional(),
  })
  .refine(
    (value) => value.name !== undefined || value.accept === true,
    'Provide a name or accept the proposal.'
  )
export type SoftwareReviewInput = z.infer<typeof softwareReviewInputSchema>

export const softwareBindingReviewInputSchema = z
  .strictObject({
    action: z.enum(['mark-current', 'needs-review', 'retarget']),
    locator: z.string().trim().min(1).max(1024).optional(),
    observedRevision: z
      .string()
      .regex(/^[0-9a-f]{40,64}$/)
      .optional(),
    reason: z.string().trim().max(500).optional(),
    userId: z.string().min(1).optional(),
  })
  .refine(
    (value) => value.action !== 'retarget' || Boolean(value.locator),
    'A replacement repository path is required to retarget.'
  )
  .refine(
    (value) =>
      value.action !== 'mark-current' || Boolean(value.observedRevision),
    'A full commit ID is required to mark current.'
  )
export type SoftwareBindingReviewInput = z.infer<
  typeof softwareBindingReviewInputSchema
>

export const softwareReconcileInputSchema = z.strictObject({
  runId: z.string().min(1),
  sourceRef: z.string().min(1).max(200),
  executionId: z.string().min(1).optional(),
  entities: z
    .array(
      z.strictObject({
        entityRef: z.string().min(1),
        relation: softwareLinkRoleSchema.default('touched'),
        rereadPaths: z.array(z.string().min(1).max(1024)).max(50).default([]),
      })
    )
    .max(25)
    .default([]),
  changes: z
    .array(
      z.strictObject({
        repositoryId: z.string().min(1),
        headRevision: z.string().regex(/^[0-9a-f]{40,64}$/),
        baseRevision: z
          .string()
          .regex(/^[0-9a-f]{40,64}$/)
          .optional(),
        paths: z
          .array(
            z.strictObject({
              path: z.string().min(1).max(1024),
              oldPath: z.string().min(1).max(1024).optional(),
              status: z.enum([
                'added',
                'modified',
                'deleted',
                'renamed',
                'renamed-edited',
              ]),
            })
          )
          .max(5000),
      })
    )
    .max(10)
    .default([]),
  contracts: z.array(reconcileContractSchema).max(500).default([]),
  behavioralHints: z.array(reconcileHintSchema).max(100).default([]),
  newFeature: z.boolean().optional(),
  behaviorChange: z.boolean().optional(),
})

export const docsHealthSchema = z.enum(['clean', 'needs-attention', 'failing'])
export type DocsHealth = z.infer<typeof docsHealthSchema>

export const softwareReconcileResultSchema = z.object({
  object: z.literal('projects.software-reconciliation'),
  runId: z.string(),
  docsStatus: z.string(),
  docsHealth: docsHealthSchema.optional(),
  units: z.object({
    covered: z.number(),
    missing: z.array(z.string()),
    stale: z.array(z.string()),
  }),
  linkedEntities: z.number(),
  staleBindings: z.number(),
  warnings: z.array(z.string()),
})

export const softwareChangeTourSchema = z.object({
  object: z.literal('projects.change-tour'),
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
  }),
  run: z.object({
    id: z.string(),
    number: z.number(),
    status: z.string(),
    docsStatus: z.string().nullable(),
  }),
  otherRuns: z.array(
    z.object({ id: z.string(), number: z.number(), status: z.string() })
  ),
  plan: z
    .strictObject({
      planId: z.string(),
      planRevisionId: z.string(),
      goal: z.string(),
    })
    .nullable(),
  whatChanged: z.string(),
  why: z.string(),
  howItWorksNow: z.string(),
  codeAreas: z.array(z.string()),
  decisions: z.array(
    z.object({ id: z.string(), title: z.string(), explanation: z.string() })
  ),
  deviations: z.array(
    z.object({ id: z.string(), title: z.string(), explanation: z.string() })
  ),
  verification: z.array(
    z.object({ name: z.string(), status: z.string(), summary: z.string() })
  ),
  followUp: z.array(z.string()),
  links: z.array(
    z.object({
      kind: z.string(),
      url: z.string(),
      label: z.string().nullable(),
    })
  ),
  entities: z.array(
    z.object({ id: z.string(), key: z.string(), name: z.string() })
  ),
  behaviourChanges: z.array(behaviourChangeSchema).default([]),
  unexpectedBehaviourChanges: z
    .array(unexpectedBehaviourChangeSchema)
    .default([]),
  statements: z.array(softwareStatementSchema).default([]),
})
export type SoftwareChangeTour = z.infer<typeof softwareChangeTourSchema>

export const softwareOverviewSchema = z.object({
  object: z.literal('projects.software-overview'),
  project: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
  }),
  totalEntities: z.number(),
  kinds: z.array(
    z.object({ kind: softwareEntityKindSchema, count: z.number() })
  ),
  areas: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      name: z.string(),
      summary: z.string().nullable(),
    })
  ),
  recent: z.array(
    z.object({ id: z.string(), key: z.string(), name: z.string() })
  ),
  needsAttention: z.object({
    staleBindings: z.number(),
    orphanedBindings: z.number(),
    proposedEntities: z.number(),
    pendingRuns: z.number(),
  }),
})

export const SOFTWARE_SEED_ROOT_KINDS = [
  'app',
  'package',
  'service',
  'api',
  'sdk',
] as const
export type SoftwareSeedRootKind = (typeof SOFTWARE_SEED_ROOT_KINDS)[number]
export const softwareSeedRootKindSchema = z.enum(SOFTWARE_SEED_ROOT_KINDS)

/**
 * M7 structural seed: one bounded structural root (app, package, service,
 * API surface, or SDK) observed in the repository. The server derives a
 * proposed entity stub plus a root source binding; callers never pass
 * file-level paths.
 */
export const softwareSeedRootSchema = z.strictObject({
  path: z.string().trim().min(1).max(1024),
  rootKind: softwareSeedRootKindSchema,
  name: z.string().trim().min(1).max(160),
  kind: softwareEntityKindSchema.optional(),
  profile: softwareProfileSchema.optional(),
})
export type SoftwareSeedRoot = z.infer<typeof softwareSeedRootSchema>

export const SOFTWARE_CATALOG_SOURCE_KINDS = [
  'workspace-package',
  'express-route',
  'prisma-model',
  'job',
  'nextjs-route',
  'product-module',
  'import-dependency',
] as const
export type SoftwareCatalogSourceKind =
  (typeof SOFTWARE_CATALOG_SOURCE_KINDS)[number]
export const softwareCatalogSourceKindSchema = z.enum(
  SOFTWARE_CATALOG_SOURCE_KINDS
)

/**
 * Deterministic repository discovery entity (workspace package, Express route,
 * Prisma model, job, Next.js route, or product module). Results are confirmed,
 * carry commit and path, and never overwrite a person's wording.
 */
export const softwareCatalogEntityInputSchema = z.strictObject({
  key: softwareEntityKeySchema,
  name: z.string().trim().min(1).max(160),
  kind: softwareEntityKindSchema,
  profile: softwareProfileSchema.default('generic'),
  parentKey: softwareEntityKeySchema.nullable().optional(),
  summary: z.string().trim().max(600).nullable().optional(),
  path: z.string().trim().min(1).max(1024),
  sourceKind: softwareCatalogSourceKindSchema,
  bindingKind: softwareBindingKindSchema.optional(),
  bindingLocator: z.string().trim().min(1).max(1024).optional(),
  bindingRole: softwareBindingRoleSchema.optional(),
  symbolName: z.string().trim().min(1).max(300).nullable().optional(),
  attributes: z.record(z.string(), z.unknown()).nullable().optional(),
})
export type SoftwareCatalogEntityInput = z.infer<
  typeof softwareCatalogEntityInputSchema
>

export const softwareCatalogRelationInputSchema = z.strictObject({
  fromKey: softwareEntityKeySchema,
  toKey: softwareEntityKeySchema,
  type: softwareRelationTypeSchema,
  note: z.string().trim().max(500).nullable().optional(),
})
export type SoftwareCatalogRelationInput = z.infer<
  typeof softwareCatalogRelationInputSchema
>

export const softwareSeedInputSchema = z
  .strictObject({
    repositoryId: z.string().trim().min(1).nullable().optional(),
    commit: z
      .string()
      .regex(/^[0-9a-f]{40,64}$/)
      .nullable()
      .optional(),
    complete: z.boolean().optional(),
    application: z.strictObject({
      key: softwareEntityKeySchema,
      name: z.string().trim().min(1).max(160),
      path: z.string().trim().min(1).max(1024).optional(),
    }),
    roots: z.array(softwareSeedRootSchema).max(200).default([]),
    entities: z.array(softwareCatalogEntityInputSchema).max(500).optional(),
    relations: z.array(softwareCatalogRelationInputSchema).max(1000).optional(),
  })
  .refine(
    (value) => value.roots.length > 0 || (value.entities?.length ?? 0) > 0,
    'Provide at least one structural root or discovered entity.'
  )
export type SoftwareSeedInput = z.infer<typeof softwareSeedInputSchema>

export const systemMapSchema = z.object({
  object: z.literal('projects.system-map'),
  applications: z.array(
    z.object({
      entityId: z.string(),
      projectId: z.string(),
      projectKey: z.string(),
      projectName: z.string(),
      key: z.string(),
      name: z.string(),
      purpose: z.string().nullable(),
      docDepth: softwareDocDepthSchema,
      parts: z.array(
        z.object({
          entityId: z.string(),
          kind: z.enum(['service', 'package', 'worker']),
          key: z.string(),
          name: z.string(),
          summary: z.string().nullable(),
        })
      ),
    })
  ),
  relations: z.array(
    z.object({
      fromEntityId: z.string(),
      // null when the reader cannot see the target
      toEntityId: z.string().nullable(),
      type: softwareRelationTypeSchema,
      crossProject: z.boolean(),
    })
  ),
  endToEndWorkflows: z.array(
    z.object({
      entityId: z.string(),
      projectKey: z.string(),
      name: z.string(),
      applications: z.array(z.string()),
    })
  ),
  truncated: z.boolean(),
})
export type SystemMap = z.infer<typeof systemMapSchema>

export const softwareSeedResultSchema = z.strictObject({
  object: z.literal('projects.software-seed'),
  application: softwareEntitySchema,
  created: z.array(softwareEntitySchema),
  existing: z.array(softwareEntitySchema),
  missing: z.array(softwareEntitySchema).default([]),
  skipped: z
    .array(z.object({ path: z.string(), reason: z.string() }))
    .default([]),
  bindingsEnsured: z.number().int().nonnegative(),
  relationsEnsured: z.number().int().nonnegative().default(0),
  systemMap: systemMapSchema.nullable().optional(),
})
export type SoftwareSeedResult = z.infer<typeof softwareSeedResultSchema>

export type SoftwareEntity = z.infer<typeof softwareEntitySchema>
export type SerializedEntity = SoftwareEntity
export type SoftwareEntityDetail = z.infer<typeof softwareEntityDetailSchema>
export type SoftwareEntityInput = z.infer<typeof softwareEntityInputSchema>
export type SoftwareRelationInput = z.infer<typeof softwareRelationInputSchema>
export type SoftwareBindingInput = z.infer<typeof softwareBindingInputSchema>
export type SoftwareWorkLinkInput = z.infer<typeof softwareWorkLinkInputSchema>
export type SoftwareReconcileInput = z.infer<
  typeof softwareReconcileInputSchema
>
export type SoftwareReconcileResult = z.infer<
  typeof softwareReconcileResultSchema
>
