import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import * as contracts from '../host-contracts/billing.js'
import { contextHeaders, type HostContext } from './host-context.js'

export function createBillingOperations(
  runtime: Runtime,
  context: HostContext = {}
): contracts.BillingOperations {
  return {
    projects: {
      list: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/billing/projects/list',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.projectsListDataSchema
        ),
      profitability: (...args) =>
        request(
          runtime,
          {
            method: 'POST',
            path: '/v1/host/billing/projects/profitability',
            body: args,
            headers: contextHeaders(context),
          },
          contracts.projectsProfitabilityDataSchema
        ),
    },
  }
}
