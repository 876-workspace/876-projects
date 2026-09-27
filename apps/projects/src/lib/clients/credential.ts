import 'server-only'

import {
  createServiceCredential,
  type ServiceCredential,
} from '@876/core/service-auth/client'

let credential: ServiceCredential | undefined

export function getServiceCredential(): ServiceCredential {
  credential ??= createServiceCredential({
    secretKey: process.env.API_876_SECRET_KEY,
  })
  return credential
}
