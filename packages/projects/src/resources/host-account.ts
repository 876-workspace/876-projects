import { request } from '../request'
import type { Runtime } from '../runtime'
import * as contracts from '../host-contracts/account'
import { contextHeaders, type HostContext } from './host-context'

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
