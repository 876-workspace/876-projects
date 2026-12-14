import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  deletedSchema,
  labelListSchema,
  labelSchema,
  type CreateLabelInput,
  type RequestOptions,
  type UpdateLabelInput,
  type UpdateLabelOptions,
} from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/labels`
}

export function createLabelsResource(runtime: Runtime) {
  return {
    list(organizationId: string, options: RequestOptions & { includeArchived?: boolean } = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId) + (options.includeArchived ? '?include_archived=true' : ''),
          signal: options.signal,
        },
        labelListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateLabelInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        labelSchema
      )
    },
    retrieve(
      organizationId: string,
      labelId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(labelId)}`,
          signal: options.signal,
        },
        labelSchema
      )
    },
    update(
      organizationId: string,
      labelId: string,
      input: UpdateLabelInput,
      options: UpdateLabelOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(labelId)}${
            options.resolve ? `?resolve=${options.resolve}` : ''
          }`,
          body: input,
          signal: options.signal,
        },
        labelSchema
      )
    },
    delete(
      organizationId: string,
      labelId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(labelId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }
}
