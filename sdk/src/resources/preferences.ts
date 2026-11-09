import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  preferenceScopeTypeSchema,
  preferenceValueSchema,
  resolvedPreferenceSchema,
  type PreferenceContext,
  type PreferenceDeleteInput,
  type PreferenceWriteInput,
} from '../types/preferences.js'

const preferenceDefinitionSummarySchema = z.object({
  key: z.string(),
  description: z.string(),
  scopes: z.array(preferenceScopeTypeSchema),
  group: z.string(),
  label: z.string(),
  enforced: z.boolean(),
  agentVisible: z.boolean(),
  agentLabel: z.string().nullable(),
  requiresFeature: z.string().nullable(),
  default: z.unknown(),
  jsonSchema: z.record(z.string(), z.unknown()).nullable(),
})

export function createPreferencesResource(runtime: Runtime) {
  const root = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/preferences`
  const query = (context: PreferenceContext) => ({
    projectId: context.projectId,
    userId: context.userId,
    teamIds: context.teamIds?.length ? context.teamIds.join(',') : undefined,
    keys: context.keys?.length ? context.keys.join(',') : undefined,
  })
  return {
    list(
      org: string,
      context: PreferenceContext = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(org),
          query: query(context),
          signal: options.signal,
        },
        z.array(resolvedPreferenceSchema)
      )
    },
    retrieve(
      org: string,
      key: string,
      context: PreferenceContext = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/${encodeURIComponent(key)}`,
          query: query(context),
          signal: options.signal,
        },
        resolvedPreferenceSchema
      )
    },
    set(
      org: string,
      key: string,
      input: PreferenceWriteInput & { projectId?: string },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(org)}/${encodeURIComponent(key)}`,
          body: input,
          signal: options.signal,
        },
        preferenceValueSchema
      )
    },
    clear(
      org: string,
      key: string,
      input: PreferenceDeleteInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(org)}/${encodeURIComponent(key)}`,
          query: input,
          signal: options.signal,
        },
        z.object({ cleared: z.boolean() })
      )
    },
    definitions(org: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/definitions`,
          signal: options.signal,
        },
        z.array(preferenceDefinitionSummarySchema)
      )
    },
  }
}
