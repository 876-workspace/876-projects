import 'server-only'
import { headers } from 'next/headers'
import { getHostServices } from './host.js'
export async function getPlatformClient() {
  return getHostServices({
    requestId: (await headers()).get('x-request-id') ?? undefined,
  }).platform
}
