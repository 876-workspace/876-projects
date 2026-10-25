import 'server-only'

import { createProjectsServiceCredential } from '@876/projects/service'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

let credential: ServiceCredential | undefined

export function getServiceCredential(): ServiceCredential {
  credential ??= createProjectsServiceCredential({
    secretKey: process.env.API_876_SECRET_KEY,
    baseUrl:
      process.env.PROJECTS_API_URL?.trim() ||
      process.env.NEXT_PUBLIC_PROJECTS_API_URL?.trim() ||
      'http://localhost:4030',
  })
  return credential
}
