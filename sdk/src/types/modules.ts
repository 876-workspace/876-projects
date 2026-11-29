import { z } from 'zod'

import { createListSchema } from '../list-schema.js'

export const projectModuleStateSchema = z.object({
  object: z.literal('project-module-state'),
  module: z.string(),
  /**
   * Organization enablement: the org override, or the catalog default when
   * no override exists. This plane alone never grants access.
   */
  isEnabled: z.boolean(),
  /** Commercial plan entitlement for this organization and module. */
  entitled: z.boolean(),
  /** Effective runtime state: entitled AND organization-enabled. */
  effective: z.boolean(),
  optional: z.boolean(),
  updatedBy: z.string().nullable(),
  updatedAt: z.number().int().nullable(),
})

export const projectModuleStateListSchema = createListSchema(projectModuleStateSchema)

export const updateProjectModuleStateSchema = z.strictObject({
  isEnabled: z.boolean(),
})

export type ProjectModuleState = z.infer<typeof projectModuleStateSchema>
