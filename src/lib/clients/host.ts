import 'server-only'
import { projectsApiUrl } from '@/lib/configuration'
import { createProjectsServiceClient } from '@876/projects/service'
import { getServiceCredential } from './credential.js'
let client: ReturnType<typeof createProjectsServiceClient> | undefined
/** Bootstrap calls cannot resolve Team actors: that resolution reads membership. */
export function getHostServices(
  context: {
    accessToken?: string
    organizationId?: string
    actorUserId?: string
    requestId?: string
  } = {}
) {
  client ??= createProjectsServiceClient({
    baseUrl: projectsApiUrl(),
    credential: getServiceCredential(),
  })
  return client.host.withContext(context)
}
