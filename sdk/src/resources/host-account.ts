import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/account.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createAccountOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.AccountOperations {
  return {
    appMemberships: {
      me: {
        retrieve: (...args) =>
          request(
            runtime,
            {
              method: 'POST',
              path: '/v1/host/account/app-memberships/me/retrieve',
              body: args,
              headers: contextHeaders(context),
            },
            contracts.appMembershipsMeRetrieveDataSchema
          ),
      },
    },
  }
}
