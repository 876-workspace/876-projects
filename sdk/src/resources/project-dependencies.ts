import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  deletedSchema,
  projectDependencyListSchema,
  projectDependencySchema,
  type AddProjectDependencyInput,
  type RequestOptions,
} from '../types.js'

function root(organizationId: string, projectId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/dependencies`
}

export function createProjectDependenciesResource(runtime: Runtime) {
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
        projectDependencyListSchema
      )
    },
    add(
      organizationId: string,
      projectId: string,
      input: AddProjectDependencyInput,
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
        projectDependencySchema
      )
    },
    remove(
      organizationId: string,
      projectId: string,
      dependencyId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId, projectId)}/${encodeURIComponent(dependencyId)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
  }
}
