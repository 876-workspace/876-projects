import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  resourcePinListSchema,
  resourcePinSchema,
  type CreateResourcePinInput,
  type UpdateResourcePinInput,
} from '../coordination.js'
import { deletedSchema, type RequestOptions } from '../types.js'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/resources`
}

export function createResourcePinsResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId, projectId),
          signal: options.signal,
        },
        resourcePinListSchema
      )
    },
    create(
      organizationId: string,
      projectId: string,
      input: CreateResourcePinInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId, projectId),
          body: input,
          signal: options.signal,
        },
        resourcePinSchema
      )
    },
    update(
      organizationId: string,
      projectId: string,
      pinId: string,
      input: UpdateResourcePinInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(pinId)}`,
          body: input,
          signal: options.signal,
        },
        resourcePinSchema
      )
    },
    delete(
      organizationId: string,
      projectId: string,
      pinId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(pinId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }
}
