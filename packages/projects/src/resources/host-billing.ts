import { request } from '../request'
import type { Runtime } from '../runtime'
import * as contracts from '../host-contracts/billing'
import { contextHeaders, type HostContext } from './host-context'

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
