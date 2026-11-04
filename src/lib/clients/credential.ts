import 'server-only'
import { projectsApiUrl, projectsServiceKey } from '@/lib/configuration'

import { createProjectsServiceCredential } from '@876/projects/service'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

let credential: ServiceCredential | undefined

export function getServiceCredential(): ServiceCredential {
  credential ??= createProjectsServiceCredential({
    secretKey: projectsServiceKey(),
    baseUrl: projectsApiUrl(),
  })
  return credential
}
