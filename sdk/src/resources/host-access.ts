import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/access.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createAccessOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.AccessOperations {
  return {
    start: (...args) =>
      request(
        runtime,
        {
          method: 'POST',
          path: '/v1/host/platform/access/start',
          body: args,
          headers: contextHeaders(context),
        },
        contracts.accessStartDataSchema
      ),
  }
}
