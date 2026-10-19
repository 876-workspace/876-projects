import { z } from 'zod'

import {
  docsContextContractSchema,
  docsContextHintSchema,
} from '@876/projects/contracts'

/**
 * M19 shadow corpus: synthetic labeled resolver cases. The canonical
 * case is a synthetic flag-mechanism regression inspired by the PR #865
 * review (feature + behavior claims with no Docs impact must surface,
 * never pass silently); it is not a replay of PR #865's actual diff,
 * which carried backend changes and lives in docs.shadow-corpus.real.ts.
 * The remaining cases cover the contract, binding, behavioral, unmapped,
 * and no-impact categories the rollout gates depend on. Expectations
 * reference tiers and counts, never database ids, so the corpus survives
 * reseeding.
 */
export const SHADOW_SEED_PREFIX = 'shadow-eval-'

export const shadowSeedBindingSchema = z.strictObject({
  entityKey: z.string(),
  entityName: z.string(),
  kind: z.string(),
  profile: z.string(),
  locator: z.string(),
  fingerprintType: z.string().nullable(),
  fingerprint: z.string().nullable(),
})
export type ShadowSeedBinding = z.infer<typeof shadowSeedBindingSchema>

/** Deterministic entity/binding graph the corpus resolves against. */
export const SHADOW_SEED_GRAPH: ShadowSeedBinding[] = [
  {
    entityKey: `${SHADOW_SEED_PREFIX}live`,
    entityName: 'Shadow Live presence',
    kind: 'service',
    profile: 'service-runtime',
    locator: 'apps/live/presence',
    fingerprintType: 'text',
    fingerprint: 'fp1:shadow-live-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}api`,
    entityName: 'Shadow HTTP API',
    kind: 'api-resource',
    profile: 'http-api',
    locator: 'apps/projects-api',
    fingerprintType: 'openapi-operation',
    fingerprint: 'fp1:shadow-api-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}sdk`,
    entityName: 'Shadow SDK',
    kind: 'module',
    profile: 'sdk-library',
    locator: 'packages/projects',
    fingerprintType: 'sdk-signature',
    fingerprint: 'fp1:shadow-sdk-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}mcp`,
    entityName: 'Shadow MCP tools',
    kind: 'service',
    profile: 'tool-contract',
    locator: 'apps/projects-mcp',
    fingerprintType: 'mcp-tool',
    fingerprint: 'fp1:shadow-mcp-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}cli`,
    entityName: 'Shadow CLI',
    kind: 'service',
    profile: 'cli',
    locator: 'packages/agent-runtime',
    fingerprintType: 'cli-command',
    fingerprint: 'fp1:shadow-cli-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}model`,
    entityName: 'Shadow data model',
    kind: 'data-model',
    profile: 'data-model',
    locator: 'apps/projects-api/prisma',
    fingerprintType: 'data-model',
    fingerprint: 'fp1:shadow-model-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}config`,
    entityName: 'Shadow config',
    kind: 'module',
    profile: 'config',
    locator: 'config',
    fingerprintType: 'config-schema',
    fingerprint: 'fp1:shadow-config-v1',
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}ui`,
    entityName: 'Shadow console UI',
    kind: 'ui-surface',
    profile: 'ui-surface',
    locator: 'apps/console',
    fingerprintType: null,
    fingerprint: null,
  },
  {
    entityKey: `${SHADOW_SEED_PREFIX}worker`,
    entityName: 'Shadow worker',
    kind: 'worker',
    profile: 'worker-job',
    locator: 'apps/projects-api/src/jobs',
    fingerprintType: 'event-payload',
    fingerprint: 'fp1:shadow-worker-v1',
  },
]

export const shadowExpectationSchema = z.strictObject({
  /** obligations: ≥1 obligation; flags: unresolved flags; none: silence. */
  impact: z.enum(['obligations', 'flags', 'none']),
  tiers: z
    .array(z.union([z.literal(1), z.literal(2), z.literal(3)]))
    .optional(),
  minObligations: z.number().int().nonnegative().optional(),
  maxObligations: z.number().int().nonnegative().optional(),
  minUnmapped: z.number().int().nonnegative().optional(),
})
export type ShadowExpectation = z.infer<typeof shadowExpectationSchema>

export const shadowCaseSchema = z.strictObject({
  id: z.string(),
  label: z.string(),
  category: z.enum([
    'canonical',
    'contract',
    'binding',
    'behavioral',
    'unmapped',
    'no-impact',
  ]),
  changedPaths: z.array(z.string()).default([]),
  contracts: z.array(docsContextContractSchema).default([]),
  behavioralHints: z.array(docsContextHintSchema).default([]),
  newFeature: z.boolean().optional(),
  behaviorChange: z.boolean().optional(),
  expect: shadowExpectationSchema,
})
export type ShadowCase = z.infer<typeof shadowCaseSchema>

export const SHADOW_CORPUS: ShadowCase[] = [
  ...['plan', 'report', 'delivery-metadata', 'task', 'handoff'].map(
    (kind): ShadowCase => ({
      id: `${kind}-only`,
      label: `${kind} record changes without software changes produce no Docs obligations`,
      category: 'no-impact',
      changedPaths: [],
      contracts: [],
      behavioralHints: [],
      expect: { impact: 'none', maxObligations: 0 },
    })
  ),
  {
    id: 'pr-865-canonical',
    label:
      'Synthetic PR #865 cross-check: feature + behavior claims with no paths must flag',
    category: 'canonical',
    changedPaths: [],
    contracts: [],
    behavioralHints: [],
    newFeature: true,
    behaviorChange: true,
    expect: { impact: 'flags' },
  },
  {
    id: 'api-contract-change',
    label: 'OpenAPI operation fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'apps/projects-api/src/modules/issues/issues.routes.ts',
        type: 'openapi-operation',
        fingerprint: 'fp1:shadow-api-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'api-binding-change',
    label: 'API implementation path changes without contract movement',
    category: 'binding',
    changedPaths: ['apps/projects-api/src/modules/issues/issues.service.ts'],
    contracts: [],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [2],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'sdk-export-change',
    label: 'SDK signature fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'packages/projects/src/resources/docs.ts',
        type: 'sdk-signature',
        fingerprint: 'fp1:shadow-sdk-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'mcp-tool-change',
    label: 'MCP tool contract fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'apps/projects-mcp/src/docs-tools.ts',
        type: 'mcp-tool',
        fingerprint: 'fp1:shadow-mcp-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'cli-change',
    label: 'CLI command fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'packages/agent-runtime/src/cli.ts',
        type: 'cli-command',
        fingerprint: 'fp1:shadow-cli-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'config-change',
    label: 'Config schema fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'config/projects.json',
        type: 'config-schema',
        fingerprint: 'fp1:shadow-config-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'model-change',
    label: 'Data model fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'apps/projects-api/prisma/schema/docs.prisma',
        type: 'data-model',
        fingerprint: 'fp1:shadow-model-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'worker-event-change',
    label: 'Worker event payload fingerprint moves',
    category: 'contract',
    changedPaths: [],
    contracts: [
      {
        path: 'apps/projects-api/src/jobs/merge.ts',
        type: 'event-payload',
        fingerprint: 'fp1:shadow-worker-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'ui-behavior-change',
    label: 'UI path changes with a behavioral hint',
    category: 'behavioral',
    changedPaths: ['apps/console/src/routes/docs.tsx'],
    contracts: [],
    behavioralHints: [
      {
        path: 'apps/console/src/routes/docs.tsx',
        note: 'Navigation order changed.',
      },
    ],
    expect: {
      impact: 'obligations',
      tiers: [2, 3],
      minObligations: 2,
      maxObligations: 2,
    },
  },
  {
    id: 'service-runtime-path',
    label: 'Live runtime source changes',
    category: 'binding',
    changedPaths: ['apps/live/presence/observer.ts'],
    contracts: [],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [2],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'refactor-many-paths-one-entity',
    label: 'Large refactor under one binding stays one obligation',
    category: 'binding',
    changedPaths: [
      'apps/projects-api/src/modules/issues/a.ts',
      'apps/projects-api/src/modules/issues/b.ts',
      'apps/projects-api/src/modules/issues/c.ts',
      'apps/projects-api/src/modules/issues/d.ts',
      'apps/projects-api/src/modules/issues/e.ts',
    ],
    contracts: [],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [2],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'scoped-feature-flag',
    label: 'Feature flag with a bound path resolves instead of flagging',
    category: 'binding',
    changedPaths: ['apps/live/presence/admission.ts'],
    contracts: [],
    behavioralHints: [],
    newFeature: true,
    expect: {
      impact: 'obligations',
      tiers: [2],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'unscoped-behavior-flag',
    label: 'Behavior claim with no paths flags for attestation',
    category: 'canonical',
    changedPaths: [],
    contracts: [],
    behavioralHints: [],
    behaviorChange: true,
    expect: { impact: 'flags' },
  },
  {
    id: 'multi-tier-change',
    label: 'Contract move plus bound path yields Tier 1 and Tier 2',
    category: 'contract',
    changedPaths: ['apps/projects-api/src/modules/issues/issues.controller.ts'],
    contracts: [
      {
        path: 'apps/projects-api/src/modules/issues/issues.routes.ts',
        type: 'openapi-operation',
        fingerprint: 'fp1:shadow-api-v2',
      },
    ],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [1, 2],
      minObligations: 2,
      maxObligations: 2,
    },
  },
  {
    id: 'unmapped-path',
    label: 'Unmapped path suggests a stub without obligating',
    category: 'unmapped',
    changedPaths: ['scripts/one-off-cleanup.sh'],
    contracts: [],
    behavioralHints: [],
    expect: { impact: 'none', minUnmapped: 1 },
  },
  {
    id: 'empty-change',
    label: 'Empty change set resolves nothing',
    category: 'no-impact',
    changedPaths: [],
    contracts: [],
    behavioralHints: [],
    expect: { impact: 'none' },
  },
  {
    id: 'unchanged-contract',
    label: 'Observed fingerprint equal to stored creates no Tier 1',
    category: 'no-impact',
    changedPaths: [],
    contracts: [
      {
        path: 'apps/projects-api/src/modules/issues/issues.routes.ts',
        type: 'openapi-operation',
        fingerprint: 'fp1:shadow-api-v1',
      },
    ],
    behavioralHints: [],
    expect: { impact: 'none' },
  },
  {
    id: 'mismatched-contract-type',
    label: 'Contract type mismatch against the stored binding stays silent',
    category: 'no-impact',
    changedPaths: [],
    contracts: [
      {
        path: 'apps/projects-api/src/modules/issues/issues.routes.ts',
        type: 'sdk-signature',
        fingerprint: 'fp1:shadow-api-v2',
      },
    ],
    behavioralHints: [],
    expect: { impact: 'none' },
  },
  {
    id: 'hint-only-advisory',
    label: 'Behavioral hint alone yields one advisory obligation',
    category: 'behavioral',
    changedPaths: [],
    contracts: [],
    behavioralHints: [
      {
        path: 'apps/live/presence/recovery.ts',
        note: 'Recovery timing changed.',
      },
    ],
    expect: {
      impact: 'obligations',
      tiers: [3],
      minObligations: 1,
      maxObligations: 1,
    },
  },
  {
    id: 'config-path-only',
    label: 'Config file change without contract movement still reviews',
    category: 'binding',
    changedPaths: ['config/flags.json'],
    contracts: [],
    behavioralHints: [],
    expect: {
      impact: 'obligations',
      tiers: [2],
      minObligations: 1,
      maxObligations: 1,
    },
  },
]

export function validateShadowCorpus(): { cases: number; errors: string[] } {
  const errors: string[] = []
  const ids = new Set<string>()
  for (const entry of SHADOW_CORPUS) {
    const parsed = shadowCaseSchema.safeParse(entry)
    if (!parsed.success) {
      errors.push(
        `${entry.id}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ')}`
      )
      continue
    }
    if (ids.has(entry.id)) errors.push(`${entry.id}: duplicate case id`)
    ids.add(entry.id)
  }
  for (const seed of SHADOW_SEED_GRAPH) {
    const parsed = shadowSeedBindingSchema.safeParse(seed)
    if (!parsed.success)
      errors.push(
        `seed ${seed.entityKey}: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
  }
  return { cases: SHADOW_CORPUS.length, errors }
}
