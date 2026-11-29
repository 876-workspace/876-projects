import { z } from 'zod'

import { docsWhySchema } from './docs-progressive.js'
import {
  entityUnderstandingSchema,
  lifecycleDefinitionSchema,
  softwareSettingSchema,
} from './knowledge.js'
import {
  softwareBindingRoleSchema,
  softwareEntityDetailSchema,
  softwareEntityKindSchema,
  softwareEntitySchema,
  softwareFreshnessSchema,
} from './software.js'

export const statementCoverageSchema = z.object({
  statements: z.number().int().nonnegative(),
  agreed: z.number().int().nonnegative(),
  verified: z.number().int().nonnegative(),
  reviewed: z.number().int().nonnegative(),
  differs: z.number().int().nonnegative(),
  undecided: z.number().int().nonnegative(),
})
export type StatementCoverage = z.infer<typeof statementCoverageSchema>

export const softwareCatalogTreeEntrySchema = z.object({
  entity: softwareEntitySchema,
  coverage: statementCoverageSchema,
  missingSource: z.boolean(),
})
export type SoftwareCatalogTreeEntry = z.infer<
  typeof softwareCatalogTreeEntrySchema
>

export const softwareCatalogTreeSchema = z.object({
  object: z.literal('projects.software-catalog'),
  project: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
    description: z.string().nullable(),
  }),
  entities: z.array(softwareCatalogTreeEntrySchema),
  truncated: z.boolean(),
})
export type SoftwareCatalogTree = z.infer<typeof softwareCatalogTreeSchema>

export const moduleBookSettingSchema = z.object({
  entity: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
    summary: z.string().nullable(),
  }),
  setting: softwareSettingSchema,
  needsReview: z.boolean().optional(),
})
export type ModuleBookSetting = z.infer<typeof moduleBookSettingSchema>

export const moduleBookLifecycleSchema = z.object({
  entity: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
    summary: z.string().nullable(),
  }),
  lifecycle: lifecycleDefinitionSchema,
})
export type ModuleBookLifecycle = z.infer<typeof moduleBookLifecycleSchema>

export const moduleBookProofSchema = z.object({
  statementId: z.string(),
  verificationId: z.string(),
  name: z.string(),
  status: z.string(),
  summary: z.string().nullable(),
  verifiedAt: z.number().nullable(),
})
export type ModuleBookProof = z.infer<typeof moduleBookProofSchema>

export const moduleBookStatementBindingSchema = z.object({
  statementId: z.string(),
  linkId: z.string(),
  role: softwareBindingRoleSchema,
  label: z.string().nullable(),
  locator: z.string(),
  symbolName: z.string().nullable(),
  freshness: softwareFreshnessSchema,
  source: z
    .object({
      provider: z.enum(['github', 'gitlab', 'bitbucket', 'generic-git']),
      permalink: z.string().nullable(),
      branchUrl: z.string().nullable(),
      copyPath: z.string(),
    })
    .nullable(),
})
export type ModuleBookStatementBinding = z.infer<
  typeof moduleBookStatementBindingSchema
>

export const moduleBookChildSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  kind: softwareEntityKindSchema,
  summary: z.string().nullable(),
})
export type ModuleBookChild = z.infer<typeof moduleBookChildSchema>

/** What a person needs to read, correct and answer on one module page. */
export const softwareModuleBookSchema = z.object({
  object: z.literal('projects.software-module-book'),
  project: z.object({
    id: z.string(),
    key: z.string(),
    name: z.string(),
  }),
  entity: softwareEntitySchema,
  parent: moduleBookChildSchema.nullable(),
  children: z.array(moduleBookChildSchema),
  overview: z.object({
    purpose: z.string().nullable(),
    whatItDoes: z.array(z.string()),
    doesNotDo: z.array(z.string()),
  }),
  understanding: entityUnderstandingSchema,
  why: docsWhySchema.nullable(),
  relations: softwareEntityDetailSchema.shape.relations,
  bindings: softwareEntityDetailSchema.shape.bindings,
  statementBindings: z.array(moduleBookStatementBindingSchema),
  statementProofs: z.array(moduleBookProofSchema),
  decisionLinks: z.array(z.object({
    targetType: z.enum(['statement', 'software-setting', 'software-setting-default']),
    targetId: z.string(),
    id: z.string(),
    displayId: z.string().nullable(),
    title: z.string(),
    status: z.string(),
  })).optional(),
  settings: z.array(moduleBookSettingSchema),
  lifecycles: z.array(moduleBookLifecycleSchema),
  docsPages: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      unitKey: z.string().nullable(),
    })
  ),
  workLinks: softwareEntityDetailSchema.shape.links,
  missingSource: z.boolean(),
})
export type SoftwareModuleBook = z.infer<typeof softwareModuleBookSchema>
