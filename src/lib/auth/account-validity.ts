import 'server-only'

import { cache } from 'react'

import { getPlatformClient } from '@/lib/clients/platform'

import { isLocalIdentity } from '@/lib/configuration'

export const isAccountUsable = cache(async function isAccountUsable(
  userId: string
): Promise<boolean> {
  if (isLocalIdentity()) {
    // The local session endpoint already checks user/organization/membership
    // activity; this per-request lookup only guards hosted account state.
    return true
  }
  const platform = await getPlatformClient()
  const { data, error } = await platform.users.retrieve({ id: userId })

  const accountGone = error?.code === 'user/not-found'
  const accountDisabled =
    data !== null &&
    data !== undefined &&
    ((data.status !== null && data.status !== 'active') || data.banned === true)

  return !accountGone && !accountDisabled
})
