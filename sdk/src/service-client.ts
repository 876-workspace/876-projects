export { createProjectsServiceCredential } from './service-credential.js'

import { createProjectsClient } from './client.js'
import type { ClientOptions } from './types.js'

/** First-party service access to Projects' current service boundary. */
export function createProjectsServiceClient(options: ClientOptions) {
  return createProjectsClient(options)
}

export type ProjectsServiceClient = ReturnType<
  typeof createProjectsServiceClient
>
export type ProjectsServiceClientOptions = ClientOptions
