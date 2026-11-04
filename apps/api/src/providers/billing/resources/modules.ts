import { z } from 'zod'

import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '@876/projects/shared/billing/types/index'

const moduleStateSchema = z.strictObject({
  object: z.literal('module_state'),
  key: z.string(),
  enabled: z.boolean(),
  isOverride: z.boolean(),
  updatedAt: z.number().int().nullable(),
})
const moduleStateListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(moduleStateSchema),
  has_more: z.literal(false),
  url: z.string(),
  total_count: z.number().int().nullable(),
})
const modulePreferencesSchema = z.strictObject({
  object: z.literal('module-preferences'),
  moduleKey: z.string(),
  values: z.record(z.string(), z.union([z.boolean(), z.string(), z.number()])),
})
const moduleUpdateBodySchema = z.strictObject({ enabled: z.boolean() })

type ModuleState = z.infer<typeof moduleStateSchema>
type ModuleStateList = z.infer<typeof moduleStateListSchema>
type ModuleUpdateParams = z.infer<typeof moduleUpdateBodySchema>

/** `$876.billing.modules.*` - effective tenant module states and overrides. */
export function createModulesResource(runtime: Runtime) {
  return {
    list(options?: RequestOptions) {
      return Request<ModuleStateList>(
        runtime,
        { method: 'GET', path: '/api/v1/modules', signal: options?.signal },
        moduleStateListSchema
      )
    },
    preferences: {
      retrieve(moduleKey: string, options?: RequestOptions) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/modules/${encodeURIComponent(moduleKey)}/preferences`,
            signal: options?.signal,
          },
          modulePreferencesSchema
        )
      },
      update(
        moduleKey: string,
        values: Record<string, boolean | string | number>,
        options?: RequestOptions
      ) {
        return Request(
          runtime,
          {
            method: 'PATCH',
            path: `/api/v1/modules/${encodeURIComponent(moduleKey)}/preferences`,
            body: { values },
            signal: options?.signal,
          },
          modulePreferencesSchema
        )
      },
    },
    update(
      moduleKey: string,
      params: ModuleUpdateParams,
      options?: RequestOptions
    ) {
      return Request<ModuleState>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/modules/${encodeURIComponent(moduleKey)}`,
          body: params,
          signal: options?.signal,
        },
        moduleStateSchema
      )
    },
  }
}
