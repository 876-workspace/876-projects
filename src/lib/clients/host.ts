import 'server-only'
import { create876ProjectsServiceClient } from '@876/projects/service'
import { getServiceCredential } from './credential.js'
let client: ReturnType<typeof create876ProjectsServiceClient> | undefined
/** Bootstrap calls cannot resolve Team actors: that resolution reads membership. */
export function getHostServices(
  context: {
    accessToken?: string
    organizationId?: string
    actorUserId?: string
    requestId?: string
  } = {}
) {
  client ??= create876ProjectsServiceClient({
    baseUrl:
      process.env.PROJECTS_API_URL?.trim() ||
      process.env.NEXT_PUBLIC_PROJECTS_API_URL?.trim() ||
      'http://localhost:4030',
    credential: getServiceCredential(),
  })
  return client.host.withContext(context)
}
