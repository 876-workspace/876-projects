export { createProjectsServiceCredential } from './service-credential.js'

import { create876ProjectsClient } from './client.js'
import type { ClientOptions } from './types.js'

/** First-party 876 service access to Projects' current service boundary. */
export function create876ProjectsServiceClient(options: ClientOptions) {
  return create876ProjectsClient(options)
}

export type ProjectsServiceClient = ReturnType<
  typeof create876ProjectsServiceClient
>
export type ProjectsServiceClientOptions = ClientOptions
