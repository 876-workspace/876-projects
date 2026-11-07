import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  preferenceValueSchema,
  resolvedPreferenceSchema,
  type PreferenceContext,
  type PreferenceDeleteInput,
  type PreferenceWriteInput,
} from '../types/preferences.js'

export function createPreferencesResource(runtime: Runtime) {
  const root = (org: string) =>
    `/v1/organizations/${encodeURIComponent(org)}/preferences`
  const query = (context: PreferenceContext) => ({
    projectId: context.projectId,
    teamIds: context.teamIds?.length ? context.teamIds.join(',') : undefined,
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
      input: PreferenceWriteInput,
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
  }
}
