import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/account'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'

export function appMembershipsMeRetrieve(
  args: z.output<typeof contracts.appMembershipsMeRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostAccountClient(context.accessToken, context.requestId)
    .appMemberships.me.retrieve(...args)
}
