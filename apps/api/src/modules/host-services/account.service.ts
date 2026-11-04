import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/account'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'
import { providerSelections } from '../../configuration/providers.js'
import { getError } from '../../http/errors.js'

export async function appMembershipsMeRetrieve(
  args: z.output<typeof contracts.appMembershipsMeRetrieveArgsSchema>,
  context: HostContext
) {
  const result = await providers.identity
    .createHostAccountClient(context.accessToken, context.requestId)
    .appMemberships.me.retrieve(...args)
  if (result.error || result.data.app_slug !== providers.identity.appSlug)
    return result
  const organizationId = args[0].organizationId
  const unavailable = () => {
    const { code, message } = getError('projects/identity-unavailable')
    return { data: null, error: { code, message } } as const
  }
  if (result.data.organization_id !== organizationId) return unavailable()
  const selection = providerSelections()
  const modules = result.data.entitled
    ? await providers.entitlements.resolveModules(
        organizationId,
        selection.identity === selection.entitlements
          ? result.data.entitled_modules
          : undefined
      )
    : []
  if (modules === null) return unavailable()
  return {
    data: { ...result.data, entitled_modules: modules },
    error: null,
  } as const
}
