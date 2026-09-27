import 'server-only'

import { create876PlatformClient } from '@876/core/platform'
import { headers } from 'next/headers'

import { getServiceCredential } from './credential'

export async function getPlatformClient() {
  return create876PlatformClient({
    credential: getServiceCredential(),
    requestId: (await headers()).get('x-request-id') ?? undefined,
  })
}
