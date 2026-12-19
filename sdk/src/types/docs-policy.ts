import { z } from 'zod'
import { DOCS_GATES, type DocsGate } from '../docs-rules.js'
import { DOCS_DEPTHS } from '../docs-templates.js'
import { docsVisibilitySchema } from './docs.js'
import { docsProfileSchema } from './docs-publications.js'

/**
 * Documentation enforcement (D08), weakest first. `disabled` is allowed for a
 * project only when its organization's floor allows it.
 */
export const DOCS_ENFORCEMENTS = [
  'disabled',
  'advisory',
  'required',
  'strict',
] as const
export const docsEnforcementSchema = z.enum(DOCS_ENFORCEMENTS)
export type DocsEnforcement = z.infer<typeof docsEnforcementSchema>

/** What must be documented, narrowest first: public contracts, or every required page. */
export const DOCS_SCOPES = ['contracts', 'all'] as const
export const docsScopeSchema = z.enum(DOCS_SCOPES)
export type DocsScope = z.infer<typeof docsScopeSchema>

/** Discovery adapters (Phase 5); each can be switched off per project. */
export const DOCS_DISCOVERY_ADAPTERS = [
  'typescript-sdk',
  'express-routes',
  'nextjs-routes',
  'openapi',
  'errors',
] as const
export const docsDiscoveryAdapterSchema = z.enum(DOCS_DISCOVERY_ADAPTERS)
export type DocsDiscoveryAdapter = z.infer<typeof docsDiscoveryAdapterSchema>

const repositoryPath = z.string().trim().min(1).max(1024)

export const docsDiscoverySettingsSchema = z.strictObject({
  adapters: z
    .partialRecord(docsDiscoveryAdapterSchema, z.boolean())
    .default({}),
  sourceRoots: z.array(repositoryPath).max(100).default([]),
  excludedPaths: z.array(repositoryPath).max(200).default([]),
  /**
   * Error code prefixes this project owns, such as `projects`. Empty: the
   * prefixes of the error registries found in its repository (D11).
   */
  errorPrefixes: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
  /** OpenAPI files to read, for services such as FastAPI that export a spec (D07). */
  openapiFiles: z.array(repositoryPath).max(50).default([]),
  /** Package path to SDK classification: `sdk` forces an SDK, `not-sdk` rules it out. */
  sdkOverrides: z
    .record(repositoryPath, z.enum(['sdk', 'not-sdk']))
    .default({}),
})
export type DocsDiscoverySettings = z.infer<typeof docsDiscoverySettingsSchema>

export const docsAgentRightsSchema = z.strictObject({
  draft: z.boolean(),
  publish: z.boolean(),
})
export type DocsAgentRights = z.infer<typeof docsAgentRightsSchema>

export const docsPublishingSettingsSchema = z.strictObject({
  /** Agent-written content waits for a person who maintains Docs (was `docs.approval`). */
  requireReview: z.boolean(),
})
export type DocsPublishingSettings = z.infer<
  typeof docsPublishingSettingsSchema
>

/** The organization's floor: the weakest values a project may choose. */
export const docsPolicyFloorSchema = z.strictObject({
  enforcement: docsEnforcementSchema.exclude(['disabled']),
  scope: docsScopeSchema,
  allowDisabled: z.boolean(),
})
export type DocsPolicyFloor = z.infer<typeof docsPolicyFloorSchema>

/** Stored values; a null or absent field inherits. */
export const docsPolicySettingsSchema = z.strictObject({
  enforcement: docsEnforcementSchema.nullable().optional(),
  scope: docsScopeSchema.nullable().optional(),
  profile: docsProfileSchema.nullable().optional(),
  depth: z.enum(DOCS_DEPTHS).nullable().optional(),
  discovery: docsDiscoverySettingsSchema.nullable().optional(),
  agentRights: docsAgentRightsSchema.nullable().optional(),
  publishing: docsPublishingSettingsSchema.nullable().optional(),
  defaultVisibility: docsVisibilitySchema.nullable().optional(),
})
export type DocsPolicySettings = z.infer<typeof docsPolicySettingsSchema>

export const docsOrganizationPolicyInputSchema =
  docsPolicySettingsSchema.extend({
    floor: docsPolicyFloorSchema.nullable().optional(),
  })
export type DocsOrganizationPolicyInput = z.infer<
  typeof docsOrganizationPolicyInputSchema
>
export const docsProjectPolicyInputSchema = docsPolicySettingsSchema
export type DocsProjectPolicyInput = z.infer<
  typeof docsProjectPolicyInputSchema
>

export const docsPolicyRecordSchema = z.object({
  object: z.literal('projects.docs-policy'),
  /** Null for the organization default. */
  projectId: z.string().nullable(),
  settings: docsPolicySettingsSchema,
  floor: docsPolicyFloorSchema.nullable(),
  updatedAt: z.number().nullable(),
})
export type DocsPolicyRecord = z.infer<typeof docsPolicyRecordSchema>

export const DOCS_POLICY_SOURCES = [
  'organization',
  'project',
  'built-in',
] as const
export const docsPolicySourceSchema = z.enum(DOCS_POLICY_SOURCES)
export type DocsPolicySource = z.infer<typeof docsPolicySourceSchema>

export const DOCS_POLICY_FIELDS = [
  'enforcement',
  'scope',
  'profile',
  'depth',
  'discovery',
  'agentRights',
  'publishing',
  'defaultVisibility',
] as const
export type DocsPolicyField = (typeof DOCS_POLICY_FIELDS)[number]

/** The policy in force for a project, with where each field came from. */
export const docsEffectivePolicySchema = z.object({
  object: z.literal('projects.docs-effective-policy'),
  projectId: z.string().nullable(),
  enforcement: docsEnforcementSchema,
  scope: docsScopeSchema,
  profile: docsProfileSchema,
  depth: z.enum(DOCS_DEPTHS),
  discovery: docsDiscoverySettingsSchema,
  agentRights: docsAgentRightsSchema,
  publishing: docsPublishingSettingsSchema,
  defaultVisibility: docsVisibilitySchema,
  floor: docsPolicyFloorSchema,
  /** The Run gate this policy implies: `off` unless enforcement is required or strict. */
  gate: z.enum(DOCS_GATES),
  sources: z.record(z.enum(DOCS_POLICY_FIELDS), docsPolicySourceSchema),
})
export type DocsEffectivePolicy = z.infer<typeof docsEffectivePolicySchema>

export function docsEnforcementRank(value: DocsEnforcement): number {
  return DOCS_ENFORCEMENTS.indexOf(value)
}
export function docsScopeRank(value: DocsScope): number {
  return DOCS_SCOPES.indexOf(value)
}
export function docsGateRank(value: DocsGate): number {
  return DOCS_GATES.indexOf(value)
}

/** The stricter of two gates; null when neither is set. */
export function stricterDocsGate(
  a: DocsGate | null | undefined,
  b: DocsGate | null | undefined
): DocsGate | null {
  if (!a) return b ?? null
  if (!b) return a
  return docsGateRank(a) >= docsGateRank(b) ? a : b
}

/**
 * The Run gate for an enforcement and scope (D08): `disabled` and `advisory`
 * never block (gaps are still computed); `required` and `strict` block on
 * the scope.
 */
export function docsGateForPolicy(policy: {
  enforcement: DocsEnforcement
  scope: DocsScope
}): DocsGate {
  return policy.enforcement === 'required' || policy.enforcement === 'strict'
    ? policy.scope
    : 'off'
}
